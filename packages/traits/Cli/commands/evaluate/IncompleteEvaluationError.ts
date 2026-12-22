import { type Cause, Data, Runtime } from "effect"
import type { AiError } from "effect/ai"
import { CliError } from "effect/cli"

import { IncompleteAssessmentReason } from "../../../Assessment/index.ts"
import * as Format from "../../../util/Format.ts"

type EvaluationActivity = "Review" | "Fix" | "Refine"

export type IncompleteEvaluationErrorReason = Data.TaggedEnum<{
  readonly IncompleteChecks: { readonly count: number }
  readonly DismissalExtractionFailed: { readonly cause: AiError.AiError }
  readonly AgentTimeout: { readonly cause: Cause.TimeoutError; readonly activity: EvaluationActivity }
}>
export const IncompleteEvaluationErrorReason = Data.taggedEnum<IncompleteEvaluationErrorReason>()

export class IncompleteEvaluationError extends Data.TaggedError("IncompleteEvaluationError")<{
  readonly reason: IncompleteEvaluationErrorReason
}> {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return IncompleteEvaluationErrorReason.$match(this.reason, {
      IncompleteChecks: ({ count }) => `${Format.pluralize(count, "check")} could not be completed.`,
      DismissalExtractionFailed: ({ cause }) =>
        cause.reason.pipe(IncompleteAssessmentReason.fromAiReason, IncompleteAssessmentReason.render),
      AgentTimeout: ({ cause, activity }) => {
        const description = (
          {
            Review: "reviewing violations",
            Fix: "fixing source violations",
            Refine: "refining inconclusive traits"
          } satisfies Record<EvaluationActivity, string>
        )[activity]
        return `${cause.message} while the agent was ${description}.`
      }
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
