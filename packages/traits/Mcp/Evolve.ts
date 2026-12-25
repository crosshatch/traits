import { Effect, FileSystem, Path, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcessSpawner } from "effect/process"

import { Database, DatabaseError } from "../Database/index.ts"
import * as Evolution from "../Evolution/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { FileAccessError, WorkspacePath } from "../schema/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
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

export const Evolve = Tool.make("evolve", {
  description:
    "Edit, split, merge, rename, add or remove project traits. In evolution, give existing workspace-relative trait file paths in before and a complete definition in the trait field of each after entry, with directory alongside trait. Omitted fields in replacement definitions are removed. Omit before to create traits or omit after to delete them. Each supplied array must be nonempty. Give a concrete reason for the change. When the user has turned the journal on with traits journal enable, traits.journal retains all versions, including intermediate and deleted definitions, and the reason for each change. Keep the approved directory. When before is omitted, specify directory for every entry. Inspect related traits and follow repository conventions. Propose new collections before saving. Use . for intentional root placement. Omit directory to preserve existing paths and colocate splits or renames with the first input. If several inputs share a retained name, specify directory to disambiguate. path filters check targets. Returns workspace-relative paths. Never weaken a trait to silence a finding.",
  parameters: S.Struct({ evolution: Evolution.EvolveInput }),
  success: S.Struct({ before: S.Array(WorkspacePath), after: S.Array(WorkspacePath) }),
  failure: S.Union([
    DatabaseError,
    FileAccessError,
    ProcessError,
    Evolution.EvolutionError,
    Evolution.JournalIntegrityError,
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
  evolve: Effect.fn("Mcp.evolve")(({ evolution }) =>
    Evolution.evolve(evolution).pipe(Effect.provide(TraitsConfig.layer))
  )
})
