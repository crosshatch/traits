import { type Cause, Data, Runtime } from "effect"
import type { AiError } from "effect/ai"
import { CliError } from "effect/cli"

import { IncompleteAssessmentReason } from "../../../Assessment/index.ts"
import * as Format from "../../../util/Format.ts"

type CheckActivity = "Review" | "Fix" | "Refine"

export type IncompleteCheckErrorReason = Data.TaggedEnum<{
  readonly IncompleteComparisons: { readonly count: number }
  readonly IncompleteChecks: { readonly count: number }
  readonly DismissalExtractionFailed: { readonly cause: AiError.AiError }
  readonly AgentTimeout: { readonly cause: Cause.TimeoutError; readonly activity: CheckActivity }
}>
export const IncompleteCheckErrorReason = Data.taggedEnum<IncompleteCheckErrorReason>()

export class IncompleteCheckError extends Data.TaggedError("IncompleteCheckError")<{
  readonly reason: IncompleteCheckErrorReason
}> {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return IncompleteCheckErrorReason.$match(this.reason, {
      IncompleteComparisons: ({ count }) => `Could not complete ${Format.pluralize(count, "trait comparison")}.`,
      IncompleteChecks: ({ count }) => `${Format.pluralize(count, "check")} could not be completed.`,
      DismissalExtractionFailed: ({ cause }) =>
        cause.reason.pipe(IncompleteAssessmentReason.fromAiReason, IncompleteAssessmentReason.render),
      AgentTimeout: ({ cause, activity }) => {
        const description = (
          {
            Review: "reviewing deviations",
            Fix: "fixing source deviations",
            Refine: "refining uncertain traits"
          } satisfies Record<CheckActivity, string>
        )[activity]
        return `${cause.message} while the agent was ${description}.`
      }
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
