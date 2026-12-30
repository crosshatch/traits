import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as String from "effect/String"

import * as Acquisition from "../Acquisition/index.ts"
import * as Preflight from "../Preflight/index.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import * as Format from "../util/Format.ts"

const firstLine = "Call reflect first for every user message or review comment when available."

const details =
  "Screen each message once, before answering. When the message needs other tools, call reflect together with the first of them instead of waiting for its result. Include questions, corrections, requests for explanations and routine requests. Handle messages separately as they arrive, even mid-turn. Do not wait for implementation approval or combine messages. Skip only replies that accept or decline a pending trait proposal and messages that just say to proceed, retry or stop. Approval of a practice you suggested is feedback, however short: reflect on the practice. For mixed replies, reflect only on new feedback. Do not mention the call to the user unless it returns a draft, a warning or an error."

export const reflectionInstructions = `${firstLine}\n${details}`

// oxlint-disable-next-line custom/no-single-use-module-bindings -- custom/strip-margin-multiline-text requires a variable.
const usage = String.stripMargin(`
| ${details}
| Use only the Traits tools currently listed.
|
| Describe the practice, alternative, rationale and limits supported by the feedback, with the reviewed code as an example. When reflect returns instructions, draft the change they describe from the conversation and submit it with proposeTraits. When several messages leave changes pending, propose them together in one call before your final answer. Never treat a recommendation as approval.
|
| When available, call check after project changes and before reporting completion. Follow check’s guidance to settle new suspicions, including metatrait findings, and recheck until no actionable findings remain. Never weaken a trait to silence a finding. If blocked, report the unsettled findings and the specific blocker, and do not retry unchanged inputs without a reason. When a tool fails, fix what its message says you can, tell the user what you cannot, then call again. When the user authorizes a trait change, call evolve with the reason, then check if available. If a tool disappears, do not retry it. When the user asks to turn Traits off, call disable. When enable is the only tool listed, Traits is off until the user asks for trait checking: then call enable.
|
| When the user asks to acquire, adopt or review traits from a submodule, a package or another directory, or traits from outside the project await review, call acquire and follow the instructions it returns.
`)

export const instructions = Effect.gen(function* () {
  const notice = yield* UpdateNotice.UpdateNotice
  const update = Option.map(notice, (message) => `Warning: ${message}`)
  const [{ issues, warnings }, status] = yield* Effect.all(
    [Preflight.check, Acquisition.survey().pipe(Effect.provide(Preflight.layerConfiguration), Effect.option)],
    { concurrency: "unbounded" }
  )
  const unreviewed = Option.flatMap(status, ({ pending }) =>
    Array.isReadonlyArrayNonEmpty(pending)
      ? Option.some(
          `${Format.pluralize(pending.length, "trait")} from outside the project ${pending.length === 1 ? "awaits" : "await"} review and ${pending.length === 1 ? "is" : "are"} not checked against. Tell the user, and offer to review them with acquire.`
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
