import { Effect, FileSystem, Path, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcessSpawner } from "effect/process"

import * as AssessmentStore from "../AssessmentStore.ts"
import { DatabaseError } from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import * as Report from "../Report/index.ts"
import { dismiss, DismissInput, RejectionReason } from "../Review/dismiss.ts"
import { Findings } from "../Review/Findings.ts"
import { FileAccessError } from "../schema/FileAccessError.ts"
import { ProcessError } from "../schema/ProcessError.ts"
import * as Trait from "../Trait/index.ts"

export const dependencies = [
  AssessmentStore.AssessmentStore,
  GitRoot,
  FileSystem.FileSystem,
  Path.Path,
  Digest.Digest,
  ChildProcessSpawner.ChildProcessSpawner
]

export const Dismiss = Tool.make("dismiss", {
  description:
    "Mark verified false positives from the latest evaluate report as passing. Only submit findings with dismissible set to true. Give each ID once with concrete evidence. Returns accepted IDs and rejected entries with an ID and reason. Re-evaluate stale findings and resolve unreadable files before retrying. Never dismiss a fix or an uncertain finding.",
  parameters: DismissInput,
  success: S.Struct({
    accepted: S.Array(Report.FindingId),
    rejected: S.Array(
      S.Struct({
        id: Report.FindingId,
        reason: RejectionReason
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
  Findings.useSync((findings) => ({
    dismiss: (input) => dismiss(input).pipe(Effect.provideService(Findings, findings))
  }))
)
