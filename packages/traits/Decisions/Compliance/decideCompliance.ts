import { Array, Effect, Record, Result, Schema as S } from "effect"

import type { PreparedTrait } from "../../Evaluation/PreparedTrait.ts"
import type * as Segment from "../../Segmentation/Segment.ts"
import { CurrentTraitsConfig } from "../../TraitsConfig/index.ts"
import { decideBatched } from "../decideBatched.ts"
import { DecisionPolicy } from "../DecisionPolicy.ts"
import * as DecisionSpend from "../DecisionSpend.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"
import * as Source from "./Source.ts"

/**
 * Decides whether each segment complies with each trait, asking about each pair at most twice.
 * The segments are first decided together. A trait is then decided for each segment alone only when
 * the answer for them together is missing, counts as a violation, or reaches the policy's recheck threshold.
 * The outcomes are returned in the order of the segments, keyed by trait name. Those of a trait that was
 * not decided alone are the ones for the segments together.
 */
export const decideCompliance = Effect.fn("Decisions.decideCompliance")(function* (pack: {
  readonly segments: Array.NonEmptyReadonlyArray<Segment.Segment>
  readonly traits: Array.NonEmptyReadonlyArray<PreparedTrait>
}) {
  const config = yield* CurrentTraitsConfig
  const policy = yield* DecisionPolicy

  const decide = (sources: Array.NonEmptyReadonlyArray<Segment.Segment>, asked: ReadonlyArray<PreparedTrait>) =>
    decideBatched({
      input: S.Struct({ sources: S.NonEmptyArray(Source.Source) }),
      value: { sources: Array.map(sources, Source.fromSegment) },
      decisions: Record.fromIterableWith(asked, (prepared) => [prepared.trait.name, ComplianceDecision.make(prepared)])
    })

  const together = yield* decide(pack.segments, pack.traits)
  const flagged =
    pack.segments.length === 1
      ? []
      : yield* Effect.filter(
          pack.traits,
          Effect.fnUntraced(
            function* ({ trait }) {
              const outcome = together.outcomes[trait.name]
              if (outcome === undefined || Result.isFailure(outcome)) {
                return true
              }
              const { probabilities } = outcome.success
              if (probabilities.violation >= policy.recheckThreshold) {
                return true
              }
              const applicability = yield* ComplianceDecision.applicability(probabilities)
              const adherence = yield* ComplianceDecision.adherence(probabilities)
              return applicability >= config.threshold && adherence < config.threshold
            },
            Effect.orElseSucceed(() => true)
          ),
          { concurrency: "unbounded" }
        )
  if (!Array.isArrayNonEmpty(flagged)) {
    return { outcomes: Array.map(pack.segments, () => together.outcomes), spend: together.spend }
  }
  const alone = yield* Effect.forEach(pack.segments, (one) => decide([one], flagged), { concurrency: "unbounded" })
  return {
    outcomes: Array.map(alone, (recheck) => ({ ...together.outcomes, ...recheck.outcomes })),
    spend: Array.reduce(alone, together.spend, (total, recheck) => DecisionSpend.add(total, recheck.spend))
  }
})
