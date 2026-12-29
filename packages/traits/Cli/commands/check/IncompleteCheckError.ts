import { Cause, Runtime, Schema as S } from "effect"
import { AiError } from "effect/ai"
import { CliError } from "effect/cli"

import { IncompleteAssessmentReason } from "../../../Assessment/index.ts"
import * as Format from "../../../util/Format.ts"

type CheckActivity = typeof CheckActivity.Type
const CheckActivity = S.Literals(["Review", "Fix", "Refine"])

/** Why a check command stopped before its results were complete. */
export type IncompleteCheckErrorReason = typeof IncompleteCheckErrorReason.Type
export const IncompleteCheckErrorReason = S.TaggedUnion({
  IncompleteComparisons: { count: S.Int.check(S.isGreaterThan(0)) },
  IncompleteChecks: { count: S.Int.check(S.isGreaterThan(0)) },
  DismissalExtractionFailed: { cause: AiError.AiError },
  AgentTimeout: { cause: S.instanceOf(Cause.TimeoutError), activity: CheckActivity }
})

export class IncompleteCheckError extends S.TaggedError<IncompleteCheckError, { readonly brand: unique symbol }>()(
  "IncompleteCheckError",
  { reason: IncompleteCheckErrorReason }
) {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return IncompleteCheckErrorReason.match(this.reason, {
      IncompleteComparisons: (incompleteComparisons) =>
        `Could not complete ${Format.pluralize(incompleteComparisons.count, "trait comparison")}.`,
      IncompleteChecks: (incompleteChecks) =>
        `${Format.pluralize(incompleteChecks.count, "check")} could not be completed.`,
      DismissalExtractionFailed: (dismissalExtractionFailed) =>
        dismissalExtractionFailed.cause.reason.pipe(
          IncompleteAssessmentReason.fromAiReason,
          IncompleteAssessmentReason.render
        ),
      AgentTimeout: (agentTimeout) => {
        const description = (
          {
            Review: "reviewing suspicions",
            Fix: "fixing source violations",
            Refine: "refining uncertain traits"
          } satisfies Record<CheckActivity, string>
        )[agentTimeout.activity]
        return `${agentTimeout.cause.message} while the agent was ${description}.`
      }
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
