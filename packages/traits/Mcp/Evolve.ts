import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as S from "effect/Schema"

import { Database, DatabaseError } from "../Database/index.ts"
import * as Evolution from "../Evolution/index.ts"
import { JournalIntegrityError } from "../experimental/Journal/index.ts"
import { GitFiles, GitRoot, GitSubmodule } from "../Git/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { FileAccessError, FilePin, WorkspacePath } from "../schema/index.ts"
import * as Tension from "../Tension/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import { ProcessError } from "../util/ProcessUtil.ts"

export const dependencies = [
  Database,
  ProjectLock.ProjectLock,
  GitRoot,
  Digest.Digest,
  FileSystem.FileSystem,
  Path.Path,
  ChildProcessSpawner.ChildProcessSpawner
]

/** What evolve is called with to save one change. */
export type EvolveParameters = typeof EvolveParameters.Type
export const EvolveParameters = S.Struct({
  evolution: Evolution.EvolveInput.annotateKey({
    description: "The approved change to save, exactly as proposeTraits returned it in the chosen adoption."
  }),
  expected: S.NonEmptyArray(FilePin.FilePin)
    .annotateKey({
      description: "The original file versions returned by proposeTraits, in the same order as before."
    })
    .pipe(S.optionalKey),
  dismissals: S.Array(Tension.TensionDismissal)
    .annotateKey({ description: "Tensions the user chose to keep both traits of, as proposeTraits returned them." })
    .pipe(S.optionalKey)
})

export const Evolve = Tool.make("evolve", {
  description:
    "Saves one change the user approved to project traits: an edit, split, merge, rename, addition or removal. Pass an adoption from proposeTraits unchanged, including expected and directory. Omit before to create traits or omit after to delete them. Each replacement definition is complete, so a field it omits is removed. A trait's path limits the files it is checked against, while directory says where it is saved. A new trait directory needs approval through proposeTraits first. When several replaced traits share a name that is kept, directory says which one each replacement stands for. Returns the workspace-relative paths replaced and saved, and next when a change saved in a submodule is left for the user to commit and push there. Never weaken a trait to silence a finding.",
  parameters: EvolveParameters,
  success: S.Struct({
    before: S.Array(WorkspacePath),
    after: S.Array(WorkspacePath),
    next: S.NonEmptyArray(S.String).pipe(S.optionalKey)
  }),
  failure: S.Union([
    DatabaseError,
    FileAccessError,
    ProcessError,
    Evolution.EvolutionError,
    JournalIntegrityError,
    Trait.TraitResolutionError,
    Frontmatter.InvalidYamlError,
    Frontmatter.MissingFrontmatterError,
    Frontmatter.UnterminatedFrontmatterError
  ]),
  dependencies
})
  .annotate(Tool.Title, "Evolve Traits")
  .annotate(Tool.Strict, true)
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)

export const toolkit = Toolkit.make(Evolve)

export const layer = toolkit.toLayer({
  evolve: Effect.fn("Mcp.evolve")(
    function* ({ evolution, expected, dismissals = [] }) {
      const saved = yield* Evolution.evolve(evolution, { expected })
      yield* Tension.dismiss(dismissals)
      const next = yield* GitSubmodule.holding([...saved.before, ...saved.after]).pipe(
        Effect.map(
          Array.map(
            (submodule) =>
              `The change is saved in the submodule ${submodule} and checked against, but not committed there. Tell the user that others get it only once it is committed and pushed in ${submodule}, and the project is committed after git add ${submodule}.`
          )
        )
      )
      return { ...saved, ...(Array.isArrayNonEmpty(next) && { next }) }
    },
    Effect.provide([TraitsConfig.layer, TraitsLock.layer, GitFiles.layer])
  )
})
