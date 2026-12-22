import { Effect, FileSystem, Path, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcessSpawner } from "effect/process"

import { DatabaseError } from "../Database/index.ts"
import * as Evolution from "../Evolution/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { FileAccessError } from "../schema/FileAccessError.ts"
import { ProcessError } from "../schema/ProcessError.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { JournalIntegrityError, TraitsJournal } from "../TraitsJournal/index.ts"
import * as Frontmatter from "../util/Frontmatter.ts"

export const dependencies = [
  TraitsJournal,
  ProjectLock.ProjectLock,
  GitRoot,
  Digest.Digest,
  FileSystem.FileSystem,
  Path.Path,
  ChildProcessSpawner.ChildProcessSpawner
]

export const Evolve = Tool.make("evolve", {
  description:
    "Edit, split, merge, rename, add or remove project traits. Give existing workspace-relative trait file paths in before and complete replacement definitions in after. Omitted fields are removed. Give a concrete reason for the change. traits.journal retains all versions, including intermediate and deleted definitions, and the reason for each change. Keep the approved directory. When before is empty, specify directory for every definition. Inspect related traits and follow repository conventions. Propose new collections before saving. Use . for intentional root placement. Omit directory to preserve existing paths and colocate splits or renames with the first input. If several inputs share a retained name, specify directory to disambiguate. path filters evaluation targets. Empty after deletes all inputs. Returns workspace-relative paths. Never weaken a trait to silence a finding.",
  parameters: Evolution.EvolveInput,
  success: S.Struct({ before: S.Array(WorkspacePath), after: S.Array(WorkspacePath) }),
  failure: S.Union([
    DatabaseError,
    FileAccessError,
    ProcessError,
    Evolution.EvolutionError,
    JournalIntegrityError,
    Frontmatter.InvalidYamlError,
    Frontmatter.MissingFrontmatterError,
    Frontmatter.UnterminatedFrontmatterError
  ]),
  dependencies
})
  .annotate(Tool.Title, "Evolve Traits")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)

export const toolkit = Toolkit.make(Evolve)

export const layer = toolkit.toLayer({
  evolve: Effect.fn("Mcp.evolve")((input) => Evolution.evolve(input).pipe(Effect.provide(TraitsConfig.layer)))
})
