import { Array, Effect, Exit, FileSystem, Option, Path, pipe, Record, Schema as S, String } from "effect"
import { ChildProcess } from "effect/process"

import { GitFiles, GitRoot } from "../Git/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { atLeastOne, Digest, FilePin, GitCommitHash, Reason, ResolvedFile, WorkspacePath } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import { TraitReplacement } from "./Evolution.ts"
import { EvolutionError, EvolutionErrorReason } from "./EvolutionError.ts"
import * as Journal from "./Journal.ts"

/** A change to trait files: the files to replace, the definitions to save in their place, and the reason. */
export type EvolveInput = typeof EvolveInput.Type
export const EvolveInput = atLeastOne(
  {
    before: S.NonEmptyArray(WorkspacePath).annotateKey({
      description: "The workspace-relative paths of the trait files this change replaces or removes."
    }),
    after: S.NonEmptyArray(TraitReplacement).annotateKey({
      description: "The complete definitions to save, in place of the files in before or as new traits."
    })
  },
  {
    reason: Reason.annotateKey({
      description: "Why these traits are changing, including the intent of any split, merge or removal."
    })
  }
)

/** Replace a set of trait files together. Stage beside each target so links never cross devices. A trait saved in a submodule is enabled in the configuration with its new digest, and one removed from a submodule loses its entry. */
export const evolve = Effect.fn("Evolution.evolve")(
  function* (
    input: EvolveInput,
    {
      refinement,
      expected
    }: {
      readonly refinement?: ResolvedFile.ResolvedFile<Trait.Trait>
      readonly expected?: ReadonlyArray<FilePin.FilePin> | undefined
    } = {}
  ) {
    const {
      before = [],
      after = [],
      reason
    } = yield* pipe(input, S.decodeEffect(EvolveInput, { onExcessProperty: "error" }))
    if (expected !== undefined && expected.length !== before.length) {
      return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.StaleApproval.make({}) })
    }
    const selected = new Set(before)
    if (selected.size !== before.length) {
      return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.DuplicateBefore.make({}) })
    }
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const traitFiles = yield* Trait.discover
    const submodules = yield* GitFiles.submodules
    const inSubmodule = (file: WorkspacePath) =>
      Array.some(submodules, (submodule) => String.startsWith(file, `${submodule}/`))
    const discovered = new Set(traitFiles)
    const parse = Frontmatter.parse(Trait.TraitFrontmatter)
    const originals = yield* Effect.forEach(
      before,
      Effect.fnUntraced(function* (file, index) {
        if (!discovered.has(file)) {
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.UnknownTrait.make({ path: file }) })
        }
        const target = path.join(root, file)
        const resolved = yield* fs.realPath(target)
        const { type } = yield* fs.lstat(target)
        if (resolved !== target || String.startsWith(path.relative(root, target), `..${path.sep}`) || type !== "File") {
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.IrregularFile.make({ path: file }) })
        }
        const content = yield* fs.readFileString(target)
        const source = { path: file, content }
        if (expected !== undefined) {
          // Approval covers the entire file, including fields omitted from the assessment digest.
          const approved = expected[index]
          if (approved?.path !== file || approved.digest !== (yield* FilePin.fromInput(source)).digest) {
            return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.StaleApproval.make({}) })
          }
        }
        if (refinement !== undefined) {
          const current = yield* Effect.option(Trait.resolve(source))
          if (
            !Option.exists(current, (current) =>
              S.toEquivalence(ResolvedFile.ResolvedFile(Trait.Trait))(refinement, current)
            )
          ) {
            return yield* EvolutionError.make({
              reason: EvolutionErrorReason.cases.ChangedBeforeRefinement.make({ path: file })
            })
          }
        }
        return yield* parse(source).pipe(Effect.map(({ frontmatter }) => ({ source, name: frontmatter.name })))
      }),
      { concurrency: 1 }
    )
    const first = originals[0]?.source.path
    const retained = Map.groupBy(originals, ({ name }) => name)
    const existingDirectories = Trait.TraitLocation.directoriesWithTraits(traitFiles)
    const destinations = new Set<WorkspacePath>()
    const replacements = yield* Effect.forEach(
      after,
      Effect.fnUntraced(function* ({ directory, trait }) {
        const { body, ...frontmatter } = trait
        const { name } = frontmatter
        const matches = retained.get(name)
        if (directory === undefined && matches !== undefined && matches.length > 1) {
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.AmbiguousReplacement.make({ name }) })
        }
        const existing = matches?.length === 1 ? matches[0]?.source : undefined
        let file: WorkspacePath
        if (directory === undefined) {
          if (first === undefined) {
            return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.MissingDirectory.make({ name }) })
          }
          file = existing?.path ?? Trait.TraitLocation.sibling({ of: first, name })
        } else if (directory === ".") {
          file = Trait.TraitLocation.file({ directory, name })
        } else {
          if (!Trait.TraitLocation.accepts({ directory, existingDirectories })) {
            return yield* EvolutionError.make({
              reason: EvolutionErrorReason.cases.InvalidDirectory.make({ directory })
            })
          }
          let folder = root
          for (const component of String.split(directory, "/")) {
            folder = path.join(folder, component)
            const current = folder
            if (!(yield* fs.exists(current))) {
              if (!String.startsWith(directory, "traits/") && current !== path.join(root, directory)) {
                return yield* EvolutionError.make({
                  reason: EvolutionErrorReason.cases.MissingParent.make({ directory })
                })
              }
              yield* Effect.acquireRelease(fs.makeDirectory(current), (_, exit) =>
                Exit.isFailure(exit) ? fs.remove(current).pipe(Effect.ignore) : Effect.void
              )
            }
            if ((yield* fs.realPath(current)) !== current) {
              return yield* EvolutionError.make({
                reason: EvolutionErrorReason.cases.IrregularDirectory.make({ directory })
              })
            }
          }
          file = Trait.TraitLocation.file({ directory, name })
        }
        if (destinations.has(file)) {
          return yield* EvolutionError.make({
            reason: EvolutionErrorReason.cases.DuplicateReplacement.make({ path: file })
          })
        }
        if (discovered.has(file) && !selected.has(file)) {
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.AlreadyExists.make({ path: file }) })
        }
        const target = path.join(root, file)
        if (inSubmodule(file) && !selected.has(file) && (yield* fs.exists(target))) {
          return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.AlreadyExists.make({ path: file }) })
        }
        destinations.add(file)
        const text = yield* pipe(
          {
            frontmatter,
            body: body === undefined ? undefined : `\n${String.trim(body)}\n`
          },
          Frontmatter.serialize(Trait.TraitFrontmatter)
        )
        const staging = yield* AtomicFile.staging(target)
        const staged = path.join(staging, "replacement")
        yield* fs.writeFileString(staged, text)
        if (existing !== undefined) {
          const { mode } = yield* fs.stat(path.join(root, existing.path))
          yield* fs.chmod(staged, mode)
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
      if (current !== content) {
        return yield* EvolutionError.make({
          reason: EvolutionErrorReason.cases.ChangedWhileEditing.make({ path: file })
        })
      }
    }
    for (const { target, staged } of replacements) {
      yield* Effect.acquireRelease(fs.link(staged, target), (_, exit) =>
        Exit.isFailure(exit) ? fs.remove(target).pipe(Effect.orDie) : Effect.void
      )
    }
    const inherited = Array.filter(replacements, ({ file }) => inSubmodule(file))
    const dropped = Array.filter(before, (file) => inSubmodule(file) && !destinations.has(file))
    let { inheritance } = yield* TraitsConfig.CurrentTraitsConfig
    if (Array.isReadonlyArrayNonEmpty(inherited) || Array.isReadonlyArrayNonEmpty(dropped)) {
      const accepted = yield* Effect.forEach(
        inherited,
        Effect.fnUntraced(function* ({ file }) {
          const { content } = yield* Trait.read(file)
          return yield* pipe(
            content,
            Digest.fromJson(Trait.Trait),
            Effect.map((digest) => [file, digest] as const)
          )
        }),
        { concurrency: 1 }
      )
      const touched = new Set([...dropped, ...Array.map(inherited, ({ file }) => file)])
      const retain = TraitsConfig.withoutRulings(touched)
      const rulings = yield* Effect.acquireRelease(
        TraitsConfig.updateInheritance((current) => {
          const { enabled, disabled } = retain(current)
          return { enabled: { ...enabled, ...Record.fromEntries(accepted) }, disabled }
        }),
        ({ previous }, exit) =>
          Exit.isFailure(exit)
            ? TraitsConfig.updateInheritance((current) => {
                const { enabled, disabled } = retain(current)
                return {
                  enabled: { ...enabled, ...Record.filter(previous.enabled, (_, file) => touched.has(file)) },
                  disabled: { ...disabled, ...Record.filter(previous.disabled, (_, file) => touched.has(file)) }
                }
              }).pipe(Effect.orDie)
            : Effect.void
      )
      inheritance = rulings.current
    }
    const updated = yield* Trait.discover.pipe(TraitsConfig.withInheritance(inheritance))
    const visible = new Set(updated)
    for (const { file } of replacements) {
      if (!visible.has(file)) {
        return yield* EvolutionError.make({ reason: EvolutionErrorReason.cases.Unreachable.make({ path: file }) })
      }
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
    // oxlint-disable-next-line effecttsgo/return-effect-in-gen -- The journal append is flattened inside the uninterruptible region.
    return Journal.append(change).pipe(Effect.as({ before, after: Array.map(replacements, ({ file }) => file) }))
  },
  (prepare) => Effect.uninterruptibleMask((restore) => restore(prepare).pipe(Effect.flatten, Effect.scoped)),
  ProjectLock.withLock("Evolution.evolve")
)
