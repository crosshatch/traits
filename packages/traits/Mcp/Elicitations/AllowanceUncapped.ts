import { Effect, Schema as S, String } from "effect"

import { promptFailed } from "../../Allowance/index.ts"
import type { ModelProvider } from "../../Provider/index.ts"
import { Money } from "../../schema/index.ts"
import * as Elicitation from "../Elicitation.ts"

/** Asks whether to run without a limit, the only way to fund a provider that reports no prices. */
export const request = Effect.fn("AllowanceUncapped.request")(
  function* (provider: ModelProvider) {
    const choice = yield* Elicitation.make({
      message: String.stripMargin(`
      | Run trait checks without a spending limit?
      |
      | The ${provider} provider reports no request prices, so a weekly USD limit cannot cap its spending. Accepting runs checks without a limit across all worktrees. Your decision model provider may charge for these requests. To cap spending instead, decline and set models.decision in traits.json to an openrouter model.
      |
      | Declining hides checking and reflection across worktrees until you resume Traits. Cancelling pauses prompts for this session.
      `),
      instructions:
        "Offer running without a limit, or decline. Return the user's choice via setAllowance with answer: { requestId, choice }. Use choice { _tag: 'Fund', value: -1 } to run without a limit, { _tag: 'Decline' } or { _tag: 'Cancel' }. Never assume consent.",
      schema: S.Struct({
        limit: S.Literal("No limit").annotate({
          title: "Weekly decision model allowance",
          description: "This provider can only run without a limit."
        })
      })
    })
    if (choice.action !== "accept") {
      return choice
    }
    const value: Money.UsdLimit = Money.Unlimited
    return { action: "accept" as const, value }
  },
  Effect.catchTags({ ElicitationDeclined: promptFailed })
)
