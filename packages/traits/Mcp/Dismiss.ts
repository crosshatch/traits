import { Effect, FileSystem, Path, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcessSpawner } from "effect/process"

import { Database, DatabaseError } from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import * as Input from "../Input/index.ts"
import * as Report from "../Report/index.ts"
import { Dismissal, Drift, Findings } from "../Review/index.ts"
import { FileAccessError } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { ProcessError } from "../util/ProcessUtil.ts"

export const dependencies = [
  Database,
  GitRoot,
  FileSystem.FileSystem,
  Path.Path,
  Digest.Digest,
  ChildProcessSpawner.ChildProcessSpawner
]

export const Dismiss = Tool.make("dismiss", {
  description:
    "Mark verified false positives from the latest check report as passing. Only submit findings with metadata.dismissible set to true. A dismissal passes everything in the finding's location, or the whole file when the finding has no location, until the file or the trait's criteria change. Dismiss only after confirming that nothing there violates the trait. Give each ID once with concrete evidence. Returns accepted IDs and rejected entries with an ID and reason. Recheck stale findings and resolve unreadable files before retrying. Never dismiss a fix or an uncertain finding.",
  parameters: Dismissal.SubmitInput,
  success: S.Struct({
    warning: S.String.pipe(S.optionalKey),
    accepted: S.Array(Report.FindingId),
    rejected: S.Array(
      S.Struct({
        id: Report.FindingId,
        reason: Dismissal.RejectionReason
      })
    )
  }),
  failure: S.Union([
    DatabaseError,
    FileAccessError,
    ProcessError,
    Input.InputResolutionError,
    Trait.TraitResolutionError
  ]),
  dependencies
})
  .annotate(Tool.Title, "Dismiss Findings")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Dismiss)

export const layer = toolkit.toLayer(
  Findings.Findings.useSync((findings) => ({
    dismiss: Effect.fn("Mcp.dismiss")(
      function* (input) {
        const result = yield* Dismissal.submit(input)
        const warning = yield* Drift.warning
        return { ...(warning !== undefined && { warning }), ...result }
      },
      Effect.provideService(Findings.Findings, findings)
    )
  }))
)
