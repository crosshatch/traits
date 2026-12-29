import { Effect, pipe, Schema as S } from "effect"

import { promptFailed } from "../../Allowance/index.ts"
import { Money } from "../../schema/index.ts"
import * as Elicitation from "../Elicitation.ts"

export const request = Effect.fn("AllowanceAmount.request")(
  function* ({
    message,
    ...annotations
  }: {
    readonly message: string
    readonly title: string
    readonly description: string
  }) {
    const instructions =
      "Offer USD 1, 5, 25, -1 (unlimited), a custom USD amount, or decline. Return the user's choice via setAllowance with answer: { requestId, choice }. Use choice { _tag: 'Fund', value } with a number in USD or -1 for unlimited, { _tag: 'Decline' } or { _tag: 'Cancel' }. Never assume consent."
    const choice = yield* Elicitation.make({
      message,
      instructions,
      schema: S.Struct({
        amount: S.Literals(["1", "5", "25", "-1", "Custom"]).annotate(annotations)
      })
    })
    if (choice.action !== "accept") {
      return choice
    }
    const { amount } = choice.content
    if (amount !== "Custom") {
      return yield* pipe(
        amount,
        S.decodeEffect(Money.UsdLimitFromString),
        Effect.map((value) => ({ action: "accept" as const, value }))
      )
    }
    const custom = yield* Elicitation.make({
      message: `${message}\nEnter the amount in USD, or -1 for no limit.`,
      instructions,
      schema: S.Struct({
        custom: S.Finite.check(S.isGreaterThanOrEqualTo(Money.Unlimited))
          .annotate(annotations)
          .pipe(S.decodeTo(Money.UsdLimit))
      })
    })
    if (custom.action !== "accept") {
      return custom
    }
    return { action: "accept" as const, value: custom.content.custom }
  },
  Effect.catchTags({ ElicitationDeclined: promptFailed })
)
