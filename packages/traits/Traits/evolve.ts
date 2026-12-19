import { Array, Effect, Exit, FileSystem, Path, pipe, Schema as S, String } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import * as GitRun from "../Git/GitRun.ts"
import { GitCommitHash } from "../schema/GitCommitHash.ts"
import { RevisionReason } from "../schema/RevisionReason.ts"
import * as Trait from "../Trait/index.ts"
import { TraitsJournal } from "../TraitsJournal/index.ts"
import * as Digest from "../util/Digest.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import { Mutex } from "../util/Mutex.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"

export type Evolution = typeof Evolution.Type
export const Evolution = S.Struct({
  before: S.Array(Trait.TraitName),
  after: S.Array(Trait.Trait),
  reason: RevisionReason.annotateKey({
    description: "Why these traits are changing, including the intent of any split, merge or removal."
  })
})

export class EvolutionError extends S.TaggedError<EvolutionError>()("EvolutionError", {
  message: S.String
}) {}

/** Replace a set of named definitions together. Stage beside each target so links never cross devices. */
export const evolve = Effect.fn("Traits.evolve")(
  function* (input: Evolution, expected?: Digest.Digest) {
    const { before, after, reason } = yield* pipe(input, S.decodeEffect(Evolution, { onExcessProperty: "error" }))
    if (before.length + after.length === 0)
      return yield* EvolutionError.make({ message: "Provide at least one trait." })
    const selected = new Set(before)
    if (selected.size !== before.length) return yield* EvolutionError.make({ message: "Duplicate trait in before." })
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const { traitFiles } = yield* WorkspaceFiles.list
    const sources = new Map<
      Trait.TraitName,
      { readonly trait: Trait.Trait; readonly file: string; readonly text: string }
    >()
    for (const file of traitFiles) {
      const text = yield* fs.readFileString(path.join(root, file))
      const { frontmatter, body } = yield* pipe({ path: file, text }, Frontmatter.parse(Trait.TraitFrontmatter))
      const trait = body === "" ? frontmatter : { ...frontmatter, body }
      if (sources.has(trait.name))
        return yield* EvolutionError.make({ message: `Ambiguous trait name: ${trait.name}.` })
      sources.set(trait.name, { file, trait, text })
    }

    const originals = yield* Effect.forEach(
      before,
      Effect.fnUntraced(function* (name) {
        const source = sources.get(name)
        if (source === undefined) return yield* EvolutionError.make({ message: `Unknown trait: ${name}.` })
        const target = path.join(root, source.file)
        const resolved = yield* fs.realPath(target)
        const stat = yield* fs.lstat(target)
        if (
          resolved !== target ||
          String.startsWith(path.relative(root, target), `..${path.sep}`) ||
          stat.type !== "File"
        ) {
          return yield* EvolutionError.make({ message: `Expected a regular workspace file: ${source.file}.` })
        }
        const digest = yield* pipe(source.trait, Digest.digest(Trait.Trait))
        if (expected !== undefined && expected !== digest)
          return yield* EvolutionError.make({ message: `Trait changed before refinement: ${name}.` })
        return { file: source.file, text: source.text, resolved: { trait: source.trait, digest } }
      }),
      { concurrency: 1 }
    )
    const first = originals[0]?.file
    const directory = first === undefined ? "." : path.dirname(first)
    const suffix = first === undefined || String.endsWith(first, ".trait.md") ? ".trait.md" : ".md"
    const names = new Set<Trait.TraitName>()
    const replacements = yield* Effect.forEach(
      after,
      Effect.fnUntraced(function* ({ body, ...trait }) {
        const { name } = trait
        if (names.has(name)) return yield* EvolutionError.make({ message: `Duplicate replacement: ${name}.` })
        names.add(name)
        const existing = sources.get(name)
        if (existing !== undefined && !selected.has(name))
          return yield* EvolutionError.make({ message: `Trait already exists: ${name}.` })
        // Workspace paths use Git separators even when the filesystem uses backslashes.
        const file =
          existing?.file ?? pipe(path.join(directory, name + suffix), String.split(path.sep), Array.join("/"))
        const target = path.join(root, file)
        const text = yield* pipe(
          {
            frontmatter: trait,
            body: body === undefined ? undefined : `\n${String.trim(body)}\n`
          },
          Frontmatter.serialize(Trait.TraitFrontmatter)
        )
        const staging = yield* fs.makeTempDirectoryScoped({ directory: path.dirname(target) })
        const staged = path.join(staging, "replacement")
        yield* fs.writeFileString(staged, text)
        if (existing !== undefined) {
          const stat = yield* fs.stat(target)
          yield* fs.chmod(staged, stat.mode)
        }
        const definition = body === undefined ? trait : { ...trait, body: String.trim(body) }
        const digest = yield* pipe(definition, Digest.digest(Trait.Trait))
        return { file, target, staged, resolved: { trait: definition, digest } }
      }),
      { concurrency: 1 }
    )

    // Keep originals until every replacement is installed and visible to the resolver.
    for (const { file, text } of originals) {
      const target = path.join(root, file)
      const staging = yield* fs.makeTempDirectoryScoped({ directory: path.dirname(target) })
      const backup = path.join(staging, "original")
      yield* Effect.acquireRelease(fs.rename(target, backup), (_, exit) =>
        Exit.isFailure(exit) ? fs.rename(backup, target).pipe(Effect.orDie) : Effect.void
      )
      const current = yield* fs.readFileString(backup)
      if (current !== text) return yield* EvolutionError.make({ message: `Trait changed while editing: ${file}.` })
    }
    for (const { target, staged } of replacements) {
      yield* Effect.acquireRelease(fs.link(staged, target), (_, exit) =>
        Exit.isFailure(exit) ? fs.remove(target).pipe(Effect.orDie) : Effect.void
      )
    }
    const visible = new Set((yield* WorkspaceFiles.list).traitFiles)
    for (const { file } of replacements) {
      if (!visible.has(file))
        return yield* EvolutionError.make({ message: `Replacement is ignored or excluded: ${file}.` })
    }
    const journal = yield* TraitsJournal
    const head = yield* GitRun.run(["-C", root, "rev-parse", "--revs-only", "HEAD"]).pipe(
      Effect.map(String.trim),
      Effect.orElseSucceed(() => "")
    )
    const gitHead = head === "" ? undefined : yield* pipe(head, S.decodeEffect(GitCommitHash))
    yield* journal.append({
      ...(gitHead === undefined ? {} : { gitHead }),
      before: Array.map(originals, ({ resolved }) => resolved),
      after: Array.map(replacements, ({ resolved }) => resolved),
      reason
    })
    return { before: Array.map(originals, ({ file }) => file), after: Array.map(replacements, ({ file }) => file) }
  },
  Effect.scoped,
  Effect.uninterruptible,
  (effect) => Mutex.use((mutex) => effect.pipe(mutex.withLock("Traits.evolve")))
)
