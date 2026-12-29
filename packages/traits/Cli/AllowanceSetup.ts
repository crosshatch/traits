import { Console, Data, Effect, Option, pipe, Schema as S, String } from "effect"
import { Prompt } from "effect/cli"

import * as Allowance from "../Allowance/index.ts"
import { type ModelProvider, reportsCost } from "../Provider/index.ts"
import { Money } from "../schema/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as CliUtil from "./CliUtil.ts"
import * as Display from "./Display.ts"

export const warnUnlimited = Display.warning(
  "Weekly allowance is unlimited. Set a limit with `traits allowance set --usd 5`."
)

/** Saves the allowance given by the flag. Without one, asks for an allowance the first time the checkout is checked. */
export const ensure = Effect.fnUntraced(function* (flag: Money.UsdLimit | undefined) {
  const { limit } = yield* Allowance.AllowanceStore.status
  if (flag !== undefined || limit !== undefined) {
    if (flag !== undefined) {
      yield* Allowance.AllowanceStore.set(limit, flag)
    }
    if ((flag ?? limit) === Money.Unlimited) {
      yield* warnUnlimited
    }
    return
  }
  if (!(yield* CliUtil.canPrompt)) {
    return yield* Allowance.AllowanceError.make({ reason: Allowance.AllowanceErrorReason.cases.NotSet.make({}) })
  }
  const { provider } = (yield* CurrentTraitsConfig).models.decision
  const asked = reportsCost[provider] ? prompt(Allowance.label, false) : confirmUncapped(provider)
  const answer = yield* asked.pipe(Effect.map(Option.getOrUndefined))
  if (answer === undefined) {
    return
  }
  yield* Allowance.AllowanceStore.set(limit, answer).pipe(
    Effect.catchTags({ AllowanceChangedError: () => Effect.void })
  )
  if ((yield* Allowance.AllowanceStore.status).limit === Money.Unlimited) {
    yield* warnUnlimited
  }
})

/** Retry unfunded checks if funding became available or the user raised the limit. */
export const raise = Effect.gen(function* () {
  if (!(yield* CliUtil.canPrompt)) {
    return false
  }
  const { available, limit } = yield* Allowance.AllowanceStore.status
  if (available !== 0) {
    return true
  }
  const current = limit ?? 0
  const answer = yield* prompt(
    `The weekly allowance of ${Money.format(current)} is used up. Enter a higher limit or -1 for no limit, or press Enter to keep these results`,
    true
  ).pipe(Effect.map(Option.getOrUndefined))
  if (answer === undefined || (answer !== Money.Unlimited && answer <= current)) {
    return false
  }
  yield* Allowance.AllowanceStore.set(limit, answer).pipe(
    Effect.catchTags({ AllowanceChangedError: () => Effect.void })
  )
  const latest = yield* Allowance.AllowanceStore.status
  if (latest.limit === Money.Unlimited) {
    yield* warnUnlimited
  }
  return latest.available !== 0
})

const quit = { QuitError: () => Console.log("").pipe(Effect.andThen(Effect.interrupt)) }

const confirmUncapped = (provider: ModelProvider) =>
  Prompt.Confirm({
    message: `The ${provider} provider reports no request prices, so a weekly USD limit cannot cap its spending. Run without a limit?`
  }).pipe(
    Prompt.run,
    Effect.map((accepted) => (accepted ? Option.some<Money.UsdLimit>(Money.Unlimited) : Option.none())),
    Effect.catchTags(quit)
  )

const Action = Data.taggedEnum<Prompt.ActionDefinition>()

// Validate while typing, including the explicit unlimited sentinel.
const prompt = (label: string, skippable: boolean) =>
  Prompt.Custom<string, Option.Option<Money.UsdLimit>>("", {
    render: (value, action) =>
      Effect.succeed(action._tag === "Beep" ? "" : `? ${label} › ${value}${action._tag === "Submit" ? "\n\n" : ""}`),
    clear: () => Effect.succeed("\r\u001B[2K"),
    process: ({ key, input }, value) => {
      if (key.name === "enter" || key.name === "return") {
        const amount = pipe(value, S.decodeOption(Money.UsdLimitFromString))
        return Effect.succeed(
          Option.isSome(amount) || (skippable && value === "") ? Action.Submit({ value: amount }) : Action.Beep()
        )
      }
      if (key.ctrl && key.name === "u") {
        return Effect.succeed(Action.NextFrame({ state: "" }))
      }
      if (key.name === "backspace") {
        return Effect.succeed(Action.NextFrame({ state: String.slice(value, 0, -1) }))
      }
      const next = value + Option.getOrElse(input, () => "")
      return Effect.succeed(
        /^(?:-1?|\d*(?:\.\d{0,9})?)$/u.test(next) ? Action.NextFrame({ state: next }) : Action.Beep()
      )
    }
  }).pipe(Prompt.run, Effect.catchTags(quit))
