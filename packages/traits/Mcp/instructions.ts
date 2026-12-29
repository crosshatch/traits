import { Array, Effect, Option, String } from "effect"

import * as Inheritance from "../Inheritance/index.ts"
import * as Preflight from "../Preflight/index.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import * as Format from "../util/Format.ts"

const firstLine = "Call reflect first for every user message or review comment when available."

const details =
  "Before answering or doing other work, screen each message once. Include questions, corrections, requests for explanations and routine requests. Handle messages separately as they arrive, even mid-turn. Do not wait for implementation approval or combine messages. Skip replies that only accept or decline a pending trait proposal. For mixed replies, reflect only on new feedback."

export const reflectionInstructions = `${firstLine}\n${details}`

// oxlint-disable-next-line custom/no-single-use-module-bindings -- custom/strip-margin-multiline-text requires a variable.
const usage = String.stripMargin(`
| ${details}
| Use only the Traits tools currently listed.
|
| Describe the practice, alternative, rationale and limits supported by the feedback, with the reviewed code as an example. When reflect returns instructions, draft the change they describe from the conversation and submit it with proposeTraits. When several messages leave changes pending, propose them together in one call before your final answer. Never treat a recommendation as approval.
|
| When available, call check after project changes and before reporting completion. Follow check’s guidance to settle new suspicions, including metatrait findings, and recheck until no actionable findings remain. When the user authorizes a trait change, call evolve with the reason, then check if available. Relay spending warnings to the user. When a tool reports that no allowance is set, ask the user for a weekly amount in USD and call setAllowance with their answer, or with 0 if they decline. Never choose an amount for them. If a tool disappears, do not retry it. When setAllowance is the only tool listed, Traits is off until the user asks for trait checking.
|
| When the user asks to inherit, adopt or review traits from a submodule, a package or another directory, or traits from outside the project await review, call inherit and follow the instructions it returns.
`)

export const instructions = Effect.gen(function* () {
  const notice = yield* UpdateNotice.UpdateNotice
  const update = Option.map(notice, (message) => `Warning: ${message}`)
  const [{ issues, warnings }, status] = yield* Effect.all(
    [Preflight.check, Inheritance.survey().pipe(Effect.provide(Preflight.layerConfiguration), Effect.option)],
    { concurrency: "unbounded" }
  )
  const unreviewed = Option.flatMap(status, ({ pending }) =>
    Array.isReadonlyArrayNonEmpty(pending)
      ? Option.some(
          `${Format.pluralize(pending.length, "trait")} from outside the project ${pending.length === 1 ? "awaits" : "await"} review and ${pending.length === 1 ? "is" : "are"} not checked against. Tell the user, and offer to review them with inherit.`
        )
      : Option.none()
  )
  return Array.join(
    [
      firstLine,
      ...Array.getSomes([
        update,
        Array.isReadonlyArrayNonEmpty(issues)
          ? Option.some(
              `Traits cannot check files until its setup is fixed. Tell the user now, before any other work, and fix what you can. Each check verifies setup again. Restart the server after changing credentials or repairing the database.\n\n${Preflight.PreflightError.make({ issues }).message}`
            )
          : Option.none(),
        unreviewed
      ]),
      ...Array.map(warnings, (warning) => `Warning: ${Preflight.describe(warning)}`),
      usage
    ],
    "\n\n"
  )
}).pipe(Effect.withSpan("Mcp.instructions"))
