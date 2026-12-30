import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as S from "effect/Schema"

import { Database, DatabaseError } from "../Database/index.ts"
import * as Evolution from "../Evolution/index.ts"
import { JournalIntegrityError } from "../experimental/Journal/index.ts"
import { GitRoot } from "../Git/index.ts"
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
    "Edit, split, merge, rename, add or remove project traits. In evolution, give existing workspace-relative trait file paths in before and a complete definition in the trait field of each after entry, with directory alongside trait. Omitted fields in replacement definitions are removed. Omit before to create traits or omit after to delete them. Each supplied array must be nonempty. Give a concrete reason for the change. Pass the entire approved adoption unchanged, including expected when present. Keep the approved directory. When before is omitted, specify directory for every entry. Propose new collections before saving. Omit directory to preserve existing paths and colocate splits or renames with the first input. If several inputs share a retained name, specify directory to disambiguate. path filters check targets. Give dismissals only when the user chose to keep both traits of a tension that proposeTraits reported, exactly as it returned them: each records that the two files can stay as they are once the change is saved, so the pair is no longer reported. Returns workspace-relative paths. Never weaken a trait to silence a finding.",
  parameters: EvolveParameters,
  success: S.Struct({ before: S.Array(WorkspacePath), after: S.Array(WorkspacePath) }),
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
      return saved
    },
    Effect.provide([TraitsConfig.layer, TraitsLock.layer])
  )
})
