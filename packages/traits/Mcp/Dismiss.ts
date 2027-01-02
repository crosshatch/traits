import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as S from "effect/Schema"
import * as SqlClient from "effect/sql/SqlClient"

import { DatabaseError } from "../Database/index.ts"
import { GitFiles, GitRoot } from "../Git/index.ts"
import * as Input from "../Input/index.ts"
import * as Report from "../Report/index.ts"
import { Dismissal, Drift, Findings } from "../Review/index.ts"
import { FileAccessError } from "../schema/index.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import * as Trait from "../Trait/index.ts"
import { ProcessError } from "../util/ProcessUtil.ts"

export const dependencies = [
  SqlClient.SqlClient,
  GitRoot,
  FileSystem.FileSystem,
  Path.Path,
  Digest.Digest,
  ChildProcessSpawner.ChildProcessSpawner,
  Segmenter
]

export const Dismiss = Tool.make("dismiss", {
  description:
    "Marks verified false positives from the latest check report as passing. Only suspicions with metadata.dismissible set to true can be dismissed. A dismissal passes everything in the finding's location, or the whole file when the finding has no location, until the text there or the trait's criteria change. Dismiss only after confirming that nothing there violates the trait. Returns the accepted IDs, and the rejected ones each with a reason. Never dismiss a finding you fixed or an uncertain match.",
  parameters: Dismissal.SubmitInput,
  success: S.Struct({
    warning: S.String.pipe(S.optionalKey),
    accepted: S.Array(Report.FindingId),
    rejected: S.Array(
      S.Struct({
        id: Report.FindingId,
        reason: Dismissal.RejectionReason
      })
    ),
    next: S.NonEmptyArray(S.String).annotateKey({ description: "What to do about stale IDs." }).pipe(S.optionalKey)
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
  .annotate(Tool.Strict, true)
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

/** What a reply says to do about stale IDs, the one rejection whose reason does not say it. */
export const staleStep = "Stale: call check and review its latest findings."

export const toolkit = Toolkit.make(Dismiss)

export const layer = toolkit.toLayer(
  Findings.Findings.useSync((findings) => ({
    dismiss: Effect.fn("Mcp.dismiss")(
      function* (input) {
        const result = yield* Dismissal.submit(input)
        const warning = yield* Drift.warning
        return {
          ...(warning !== undefined && { warning }),
          ...result,
          ...(Array.some(result.rejected, (rejection) => rejection.reason === "Stale") && {
            next: Array.make(staleStep)
          })
        }
      },
      Effect.provideService(Findings.Findings, findings),
      Effect.provide(GitFiles.layer)
    )
  }))
)
