import { Array, Effect, Equal, Exit, FileSystem, Path, pipe, Schema as S, String } from "effect"
import { ChildProcess } from "effect/process"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { GitCommitHash } from "../schema/GitCommitHash.ts"
import { Reason } from "../schema/Reason.ts"
import { isTraitFilePath } from "../schema/TraitFilePath.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import * as Trait from "../Trait/index.ts"
import { TraitsJournal } from "../TraitsJournal/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"
import { directories, isDestination } from "./TraitDirectory.ts"

export type EvolveInput = typeof EvolveInput.Type
export const EvolveInput = S.Struct({
  before: S.Array(WorkspacePath),
  after: S.Array(Trait.TraitReplacement),
  reason: Reason.annotateKey({
    description: "Why these traits are changing, including the intent of any split, merge or removal."
  })
})

export class EvolutionError extends S.TaggedError<EvolutionError>()("EvolutionError", {
  message: S.String
}) {}

/** Replace a set of trait files together. Stage beside each target so links never cross devices. */
export const evolve = Effect.fn("Evolution.evolve")(
  function* (input: EvolveInput, expected?: Input.FilePin) {
    const { before, after, reason } = yield* pipe(input, S.decodeEffect(EvolveInput, { onExcessProperty: "error" }))
    if (before.length + after.length === 0)
      return yield* EvolutionError.make({ message: "Provide at least one trait." })
    const selected = new Set(before)
    if (selected.size !== before.length) return yield* EvolutionError.make({ message: "Duplicate trait in before." })
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const { traitFiles } = yield* WorkspaceFiles.list
    const discovered = new Set(traitFiles)
    const parse = Frontmatter.parse(Trait.TraitFrontmatter)
    const originals = yield* Effect.forEach(
      before,
      Effect.fnUntraced(function* (file) {
        if (!discovered.has(file)) return yield* EvolutionError.make({ message: `Unknown trait: ${file}.` })
        const target = path.join(root, file)
        const resolved = yield* fs.realPath(target)
        const stat = yield* fs.lstat(target)
        if (
          resolved !== target ||
          String.startsWith(path.relative(root, target), `..${path.sep}`) ||
          stat.type !== "File"
        ) {
          return yield* EvolutionError.make({ message: `Expected a regular workspace file: ${file}.` })
        }
        const content = yield* fs.readFileString(target)
        const source = { path: file, content }
        if (expected !== undefined) {
          const current = yield* Input.pin(source)
          if (!Equal.equals(expected, current))
            return yield* EvolutionError.make({ message: `Trait changed before refinement: ${file}.` })
        }
        const { frontmatter } = yield* parse(source)
        return { source, name: frontmatter.name }
      }),
      { concurrency: 1 }
    )
    const first = originals[0]?.source.path
    const retained = Map.groupBy(originals, ({ name }) => name)
    const choices = directories(traitFiles)
    const destinations = new Set<WorkspacePath>()
    const replacements = yield* Effect.forEach(
      after,
      Effect.fnUntraced(function* ({ body, directory: destination, ...trait }) {
        const { name } = trait
        const matches = retained.get(name)
        if (destination === undefined && matches !== undefined && matches.length > 1)
          return yield* EvolutionError.make({ message: `Specify a directory for ambiguous replacement: ${name}.` })
        const existing = matches?.length === 1 ? matches[0]?.source : undefined
        let file: WorkspacePath
        if (destination === undefined) {
          if (first === undefined)
            return yield* EvolutionError.make({ message: `Specify a directory for new trait ${name}.` })
          const suffix = String.endsWith(first, ".trait.md") ? ".trait.md" : ".md"
          file = existing?.path ?? String.replace(first, /[^/]+$/u, name + suffix)
        } else if (destination === ".") {
          file = `${name}.trait.md`
        } else {
          if (!isDestination(destination, choices))
            return yield* EvolutionError.make({ message: `Invalid trait directory: ${destination}.` })
          let folder = root
          for (const component of String.split(destination, "/")) {
            folder = path.join(folder, component)
            const current = folder
            if (!(yield* fs.exists(current))) {
              if (!String.startsWith(destination, "traits/") && current !== path.join(root, destination))
                return yield* EvolutionError.make({ message: `Missing parent for trait directory: ${destination}.` })
              yield* Effect.acquireRelease(fs.makeDirectory(current), (_, exit) =>
                Exit.isFailure(exit) ? fs.remove(current).pipe(Effect.ignore) : Effect.void
              )
            }
            if ((yield* fs.realPath(current)) !== current)
              return yield* EvolutionError.make({ message: `Expected a regular trait directory: ${destination}.` })
          }
          const base = `${destination}/${name}`
          file = isTraitFilePath(`${base}.md`) ? `${base}.md` : `${base}.trait.md`
        }
        if (destinations.has(file)) return yield* EvolutionError.make({ message: `Duplicate replacement: ${file}.` })
        if (discovered.has(file) && !selected.has(file))
          return yield* EvolutionError.make({ message: `Trait already exists: ${file}.` })
        destinations.add(file)
        const target = path.join(root, file)
        const text = yield* pipe(
          {
            frontmatter: trait,
            body: body === undefined ? undefined : `\n${String.trim(body)}\n`
          },
          Frontmatter.serialize(Trait.TraitFrontmatter)
        )
        const staging = yield* AtomicFile.staging(target)
        const staged = path.join(staging, "replacement")
        yield* fs.writeFileString(staged, text)
        if (existing !== undefined) {
          const stat = yield* fs.stat(path.join(root, existing.path))
          yield* fs.chmod(staged, stat.mode)
        }
        return { file, target, staged, content: text }
      }),
      { concurrency: 1 }
    )

    // Keep originals until every replacement is installed and visible to the resolver.
    for (const {
      source: { path: file, content: text }
    } of originals) {
      const target = path.join(root, file)
      const staging = yield* AtomicFile.staging(target)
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
    const updated = yield* WorkspaceFiles.list
    const visible = new Set(updated.traitFiles)
    for (const { file } of replacements) {
      if (!visible.has(file))
        return yield* EvolutionError.make({ message: `Replacement is ignored or excluded: ${file}.` })
    }
    const head = yield* ChildProcess.make("git", ["-C", root, "rev-parse", "--revs-only", "HEAD"]).pipe(
      ProcessUtil.run,
      ProcessUtil.checked,
      Effect.map(String.trim),
      Effect.orElseSucceed(() => "")
    )
    const gitHead = head === "" ? undefined : yield* pipe(head, S.decodeEffect(GitCommitHash))
    const change = {
      ...(gitHead === undefined ? {} : { gitHead }),
      before: Array.map(originals, ({ source }) => source),
      after: Array.map(replacements, ({ file, content }) => ({ path: file, content })),
      reason
    }
    const journal = yield* TraitsJournal
    return journal.append(change).pipe(Effect.as({ before, after: Array.map(replacements, ({ file }) => file) }))
  },
  (prepare) => Effect.uninterruptibleMask((restore) => restore(prepare).pipe(Effect.flatten, Effect.scoped)),
  ProjectLock.withLock("Evolution.evolve")
)
