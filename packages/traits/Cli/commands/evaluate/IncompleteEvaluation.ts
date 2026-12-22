import { type Cause, Data, Runtime } from "effect"
import type { AiError } from "effect/ai"
import { CliError } from "effect/cli"

import * as IncompleteAssessmentReason from "../../../Assessment/IncompleteAssessmentReason.ts"
import * as Format from "../../../util/Format.ts"

type EvaluationActivity = "Review" | "Fix" | "Refine"

export type IncompleteEvaluationReason = Data.TaggedEnum<{
  readonly IncompleteChecks: { readonly count: number }
  readonly DismissalExtractionFailed: { readonly cause: AiError.AiError }
  readonly AgentTimeout: { readonly cause: Cause.TimeoutError; readonly activity: EvaluationActivity }
}>
export const IncompleteEvaluationReason = Data.taggedEnum<IncompleteEvaluationReason>()

export class IncompleteEvaluation extends Data.TaggedError("IncompleteEvaluation")<{
  readonly reason: IncompleteEvaluationReason
}> {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return IncompleteEvaluationReason.$match(this.reason, {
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
