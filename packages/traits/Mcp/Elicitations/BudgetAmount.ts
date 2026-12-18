import { Data, Effect, Option, Schema as S } from "effect"
import { type McpSchema, McpServer } from "effect/ai"

import { Budget } from "../../Budget/index.ts"

export class BudgetPromptError extends Data.TaggedError("BudgetPromptError")<{
  readonly cause: McpSchema.ElicitationDeclined
}> {
  override get message() {
    return "The MCP client could not display or complete the budget prompt. Check that it supports form elicitation."
  }
}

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
  }).pipe(
    Effect.asSome,
    Effect.catchTag("ElicitationDeclined", (error) =>
      error.cause === undefined ? Effect.succeed(Option.none<Budget>()) : new BudgetPromptError({ cause: error })
    )
  )
