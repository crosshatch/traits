import { Array, Effect, Option, Record, Ref, Result } from "effect"

import { CurrentBudget } from "../Budget/index.ts"
import { decideCompliance } from "../Decisions/Compliance/decideCompliance.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { DecisionModelError } from "./DecisionModelError.ts"
import { IncompleteReason } from "./IncompleteReason.ts"
import * as SegmentResult from "./SegmentResult.ts"

/** Check before starting an agent or sending a pack to the decision model. */
export const blockedBy = Effect.fnUntraced(function* (rejection: Ref.Ref<Option.Option<DecisionModelError>>) {
  const budget = yield* CurrentBudget
  if ((yield* budget.remaining) <= 0) return IncompleteReason.cases.BudgetExhausted.make({})
  const rejected = yield* Ref.get(rejection)
  if (Option.isSome(rejected)) return IncompleteReason.cases.ModelUnavailable.make({})
  return undefined
})

/** Returns one trait lookup per segment in input order. A provider rejection stops further requests across files. */
export const evaluatePack = Effect.fn("Evaluation.evaluatePack")(function* (
  pack: Parameters<typeof decideCompliance>[0],
  rejection: Ref.Ref<Option.Option<DecisionModelError>>
) {
  const budget = yield* CurrentBudget
  const config = yield* CurrentTraitsConfig
  const incomplete = (result: SegmentResult.SegmentResult) => Array.map(pack.segments, () => () => result)
  const reason = yield* blockedBy(rejection)
  if (reason !== undefined) return incomplete(Result.fail(reason))
  return yield* decideCompliance(pack).pipe(
    Effect.tap((decision) => budget.charge(decision.spend.cost)),
    Effect.flatMap((decision) =>
      Effect.forEach(
        pack.segments,
        Effect.fnUntraced(function* (segment, index) {
          const outcomes = decision.outcomes[index]
          const entries = yield* Effect.forEach(
            pack.traits,
            ({ trait }) =>
              SegmentResult.fromOutcome(segment, outcomes?.[trait.name], config.threshold).pipe(
                Effect.map((result) => [trait.name, result] as const)
              ),
            { concurrency: "unbounded" }
          )
          const byTrait: Record<string, SegmentResult.SegmentResult> = Record.fromEntries(entries)
          return (name: string) => byTrait[name] ?? SegmentResult.invalid
        }),
        { concurrency: "unbounded" }
      )
    ),
    Effect.catchTags({
      AiError: Effect.fnUntraced(function* (error) {
        const rejected = DecisionModelError.fromAiError(error, config.models.decision)
        if (rejected !== undefined) {
          yield* Ref.set(rejection, Option.some(rejected))
        }
        const result = SegmentResult.fromAiError(error)
        return incomplete(result)
      })
    })
  )
})
