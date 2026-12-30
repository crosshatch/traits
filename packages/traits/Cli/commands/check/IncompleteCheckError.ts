import * as AiError from "effect/ai/AiError"
import * as Cause from "effect/Cause"
import * as CliError from "effect/cli/CliError"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

import { IncompleteAssessmentReason } from "../../../Assessment/index.ts"
import * as Format from "../../../util/Format.ts"

/** Why a check command stopped before its results were complete. */
export type IncompleteCheckErrorReason = typeof IncompleteCheckErrorReason.Type
export const IncompleteCheckErrorReason = S.TaggedUnion({
  IncompleteComparisons: { count: S.Int.check(S.isGreaterThan(0)) },
  IncompleteChecks: { count: S.Int.check(S.isGreaterThan(0)) },
  DismissalExtractionFailed: { cause: AiError.AiError },
  AgentTimeout: { cause: S.instanceOf(Cause.TimeoutError) }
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
      AgentTimeout: (agentTimeout) => `${agentTimeout.cause.message} while the agent was reviewing suspicions.`
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
