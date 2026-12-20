import { Console, Data, Effect, Option, Schema as S, String } from "effect"
import { Prompt } from "effect/cli"

import * as Allowance from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as Format from "../util/Format.ts"
import * as CliUtil from "./CliUtil.ts"

/** Saves the allowance given by the flag. Without one, asks for an allowance the first time the checkout is evaluated. */
export const ensure = Effect.fnUntraced(function* (flag: Allowance.AllowanceLimit | undefined) {
  const allowance = yield* AllowanceStore.AllowanceStore
  const { limit } = yield* allowance.status
  if (flag !== undefined) return yield* allowance.set(limit, flag)
  if (limit !== undefined) return
  if (!(yield* CliUtil.canPrompt))
    return yield* Allowance.AllowanceError.make({ reason: Allowance.AllowanceErrorReason.cases.NotSet.make({}) })
  const answer = yield* prompt(Allowance.label, false)
  if (Option.isSome(answer))
    yield* allowance.set(undefined, answer.value).pipe(Effect.catchTag("AllowanceChangedError", () => Effect.void))
})

/** Retry unfunded checks if tokens became available or the user raised the limit. */
export const raise = Effect.gen(function* () {
  if (!(yield* CliUtil.canPrompt)) return false
  const allowance = yield* AllowanceStore.AllowanceStore
  const { limit, available } = yield* allowance.status
  if (available > 0) return true
  const current = limit ?? 0
  const answer = yield* prompt(
    `The weekly allowance of ${Format.pluralize(current, "token")} is used up. New weekly limit, or Enter to keep these results`,
    true
  )
  if (Option.isNone(answer) || answer.value <= current) return false
  yield* allowance.set(limit, answer.value).pipe(Effect.catchTag("AllowanceChangedError", () => Effect.void))
  const latest = yield* allowance.status
  return latest.available > 0
})

const Action = Data.taggedEnum<Prompt.ActionDefinition>()

// Prompt.Number has no suffixes and Prompt.String only validates on submission.
const prompt = (label: string, skippable: boolean) =>
  Prompt.Custom<string, Option.Option<Allowance.AllowanceLimit>>("", {
    render: (value, action) =>
      Effect.succeed(action._tag === "Beep" ? "" : `? ${label} › ${value}${action._tag === "Submit" ? "\n\n" : ""}`),
    clear: () => Effect.succeed("\r\u001B[2K"),
    process: ({ key, input }, value) => {
      if (key.name === "enter" || key.name === "return") {
        const amount = S.decodeOption(Allowance.AllowanceLimitFromString)(value)
        return Effect.succeed(
          Option.isSome(amount) || (skippable && value === "") ? Action.Submit({ value: amount }) : Action.Beep()
        )
      }
      if (key.ctrl && key.name === "u") return Effect.succeed(Action.NextFrame({ state: "" }))
      if (key.name === "backspace") return Effect.succeed(Action.NextFrame({ state: String.slice(value, 0, -1) }))
      const next = value + Option.getOrElse(input, () => "")
      return Effect.succeed(/^\d*\.?\d*[kmb]?$/iu.test(next) ? Action.NextFrame({ state: next }) : Action.Beep())
    }
  }).pipe(
    Prompt.run,
    Effect.catchTag("QuitError", () => Console.log("").pipe(Effect.andThen(Effect.interrupt)))
  )
