import { Data, Runtime } from "effect"
import type { AiError } from "effect/ai"
import { CliError } from "effect/cli"

import * as IncompleteAssessmentReason from "../../../Assessment/IncompleteAssessmentReason.ts"

export class IncompleteEvaluation extends Data.TaggedError("IncompleteEvaluation")<{
  readonly cause?: AiError.AiError
}> {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return (
      this.cause?.reason.pipe(IncompleteAssessmentReason.fromAiReason, IncompleteAssessmentReason.render) ??
      "Some checks could not be completed."
    )
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
