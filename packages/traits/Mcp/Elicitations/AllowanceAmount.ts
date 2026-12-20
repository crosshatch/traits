import { Effect, Option, Schema as S } from "effect"
import { McpServer } from "effect/ai"

import { AllowanceLimit, AllowanceError, AllowanceErrorReason } from "../../Allowance/index.ts"

const presets = { "1M": 1_000_000, "5M": 5_000_000, "25M": 25_000_000 } as const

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
      schema: S.Struct({ amount: S.Literals(["1M", "5M", "25M", "Custom"]).annotate(annotations) })
    })
    if (amount !== "Custom") {
      return AllowanceLimit.make(presets[amount])
    }
    const { custom } = yield* McpServer.elicit({
      message: "Enter the amount, in tokens.",
      schema: S.Struct({ custom: AllowanceLimit.annotate(annotations) })
    })
    return custom
  }).pipe(
    Effect.asSome,
    Effect.catchTag("ElicitationDeclined", (cause) =>
      cause.cause === undefined
        ? Effect.succeed(Option.none<AllowanceLimit>())
        : AllowanceError.make({ reason: AllowanceErrorReason.cases.PromptFailed.make({ cause }) })
    )
  )
