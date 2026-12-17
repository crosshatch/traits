import { Effect, Schema as S } from "effect"
import { McpServer } from "effect/ai"

import { Budget } from "../../Budget/index.ts"

const presets = { $10: 10, $20: 20, $50: 50 } as const

export const request = ({
  message,
  ...annotations
}: {
  readonly message: string
  readonly title: string
  readonly description: string
}) =>
  Effect.gen(function* () {
    const { amount } = yield* McpServer.elicit({
      message,
      schema: S.Struct({ amount: S.Literals(["$10", "$20", "$50", "Custom"]).annotate(annotations) })
    })
    if (amount !== "Custom") {
      return presets[amount]
    }
    const { custom } = yield* McpServer.elicit({
      message: "Enter the amount, in US dollars.",
      schema: S.Struct({ custom: Budget.annotate(annotations) })
    })
    return custom
  })
