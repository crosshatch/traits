import { Array, Effect, Exit, FileSystem, Option, Path, pipe, Schema as S, String } from "effect"
import { ChildProcess } from "effect/process"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { atLeastOne, GitCommitHash, Reason, WorkspacePath } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import { EvolutionError, EvolutionErrorReason } from "./EvolutionError.ts"
import { Journal } from "./Journal.ts"

export type EvolveInput = typeof EvolveInput.Type
export const EvolveInput = atLeastOne(
  { before: S.NonEmptyArray(WorkspacePath), after: S.NonEmptyArray(Trait.TraitReplacement) },
  {
    reason: Reason.annotateKey({
      description: "Why these traits are changing, including the intent of any split, merge or removal."
    })
  }
)

const sameTrait = S.toEquivalence(Input.ResolvedFile(Trait.Trait))

/** Replace a set of trait files together. Stage beside each target so links never cross devices. */
export const evolve = Effect.fn("Evolution.evolve")(
  function* (input: EvolveInput, expected?: Input.ResolvedFile<Trait.Trait>) {
    const {
      before = [],
      after = [],
      reason
    } = yield* pipe(input, S.decodeEffect(EvolveInput, { onExcessProperty: "error" }))
    const selected = new Set(before)
    if (selected.size !== before.length)
      return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.DuplicateBefore.make({}) })
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const traitFiles = yield* Trait.discover
    const discovered = new Set(traitFiles)
    const parse = Frontmatter.parse(Trait.TraitFrontmatter)
    const originals = yield* Effect.forEach(
      before,
      Effect.fnUntraced(function* (file) {
        if (!discovered.has(file))
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.UnknownTrait.make({ path: file }) })
        const target = path.join(root, file)
        const resolved = yield* fs.realPath(target)
        const stat = yield* fs.lstat(target)
        if (
          resolved !== target ||
          String.startsWith(path.relative(root, target), `..${path.sep}`) ||
          stat.type !== "File"
        ) {
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.IrregularFile.make({ path: file }) })
        }
        const content = yield* fs.readFileString(target)
        const source = { path: file, content }
        if (expected !== undefined) {
          const current = yield* Effect.option(Trait.resolve(source))
          if (!Option.exists(current, (current) => sameTrait(expected, current)))
            return yield* EvolutionError.make({
              reason: EvolutionErrorReason.cases.ChangedBeforeRefinement.make({ path: file })
            })
        }
        const { frontmatter } = yield* parse(source)
        return { source, name: frontmatter.name }
      }),
      { concurrency: 1 }
    )
    const first = originals[0]?.source.path
    const retained = Map.groupBy(originals, ({ name }) => name)
    const existingDirectories = Trait.TraitLocation.directoriesWithTraits(traitFiles)
    const destinations = new Set<WorkspacePath>()
    const replacements = yield* Effect.forEach(
      after,
      Effect.fnUntraced(function* ({ body, directory: destination, ...trait }) {
        const { name } = trait
        const matches = retained.get(name)
        if (destination === undefined && matches !== undefined && matches.length > 1)
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.AmbiguousReplacement.make({ name }) })
        const existing = matches?.length === 1 ? matches[0]?.source : undefined
        let file: WorkspacePath
        if (destination === undefined) {
          if (first === undefined)
            return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.MissingDirectory.make({ name }) })
          const suffix = String.endsWith(first, ".trait.md") ? ".trait.md" : ".md"
          file = existing?.path ?? String.replace(first, /[^/]+$/u, name + suffix)
        } else if (destination === ".") {
          file = `${name}.trait.md`
        } else {
          if (!Trait.TraitLocation.accepts({ directory: destination, existingDirectories }))
            return yield* EvolutionError.make({
              reason: EvolutionErrorReason.cases.InvalidDirectory.make({ directory: destination })
            })
          let folder = root
          for (const component of String.split(destination, "/")) {
            folder = path.join(folder, component)
            const current = folder
            if (!(yield* fs.exists(current))) {
              if (!String.startsWith(destination, "traits/") && current !== path.join(root, destination))
                return yield* EvolutionError.make({
                  reason: EvolutionErrorReason.cases.MissingParent.make({ directory: destination })
                })
              yield* Effect.acquireRelease(fs.makeDirectory(current), (_, exit) =>
                Exit.isFailure(exit) ? fs.remove(current).pipe(Effect.ignore) : Effect.void
              )
            }
            if ((yield* fs.realPath(current)) !== current)
              return yield* EvolutionError.make({
                reason: EvolutionErrorReason.cases.IrregularDirectory.make({ directory: destination })
              })
          }
          file = `${destination}/${name}${Trait.TraitLocation.isTraitDirectory(destination) ? ".md" : ".trait.md"}`
        }
        if (destinations.has(file))
          return yield* EvolutionError.make({
            reason: EvolutionErrorReason.cases.DuplicateReplacement.make({ path: file })
          })
        if (discovered.has(file) && !selected.has(file))
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.AlreadyExists.make({ path: file }) })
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
      source: { path: file, content }
    } of originals) {
      const target = path.join(root, file)
      const staging = yield* AtomicFile.staging(target)
      const backup = path.join(staging, "original")
      yield* Effect.acquireRelease(fs.rename(target, backup), (_, exit) =>
        Exit.isFailure(exit) ? fs.rename(backup, target).pipe(Effect.orDie) : Effect.void
      )
      const current = yield* fs.readFileString(backup)
      if (current !== content)
        return yield* EvolutionError.make({
          reason: EvolutionErrorReason.cases.ChangedWhileEditing.make({ path: file })
        })
    }
    for (const { target, staged } of replacements) {
      yield* Effect.acquireRelease(fs.link(staged, target), (_, exit) =>
        Exit.isFailure(exit) ? fs.remove(target).pipe(Effect.orDie) : Effect.void
      )
    }
    const updated = yield* Trait.discover
    const visible = new Set(updated)
    for (const { file } of replacements) {
      if (!visible.has(file))
        return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.Unreachable.make({ path: file }) })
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
    const journal = yield* Journal
    return journal.append(change).pipe(Effect.as({ before, after: Array.map(replacements, ({ file }) => file) }))
  },
  (prepare) => Effect.uninterruptibleMask((restore) => restore(prepare).pipe(Effect.flatten, Effect.scoped)),
  ProjectLock.withLock("Evolution.evolve")
)
