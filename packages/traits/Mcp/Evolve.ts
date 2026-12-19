import { Effect, FileSystem, Path, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcessSpawner } from "effect/process"

import { GitRoot } from "../Git/GitRoot.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import * as Traits from "../Traits/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { TraitsJournal } from "../TraitsJournal/index.ts"

export const services = [
  TraitsJournal,
  ProjectLock.ProjectLock,
  GitRoot,
  Digest.Digest,
  FileSystem.FileSystem,
  Path.Path,
  ChildProcessSpawner.ChildProcessSpawner
] as const

export const Evolve = Tool.make("evolve", {
  description:
    "Edit, split, merge, rename, add or remove project traits. Give existing names in before and complete replacement definitions in after. Omitted fields are removed. Give a concrete reason for the change. traits.journal retains all versions, including intermediate and deleted definitions, and the reason for each change. New names go beside the first input or at the workspace root if before is empty. Empty after deletes all inputs. Returns workspace-relative paths. Never weaken a trait to silence a finding.",
  parameters: Traits.Evolution,
  success: S.Struct({ before: S.Array(S.String), after: S.Array(S.String) }),
  failure: S.ErrorInstance(),
  dependencies: [...services]
})
  .annotate(Tool.Title, "Evolve traits")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)

export const toolkit = Toolkit.make(Evolve)

export const layer = toolkit.toLayer({
  evolve: Effect.fn("Mcp.evolve")((input) => Traits.evolve(input).pipe(Effect.provide(TraitsConfig.layer)))
})
