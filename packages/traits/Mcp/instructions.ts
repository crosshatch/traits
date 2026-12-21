import { Array, Effect, Option, String } from "effect"

import * as Preflight from "../Preflight/index.ts"
import * as UpdateNotice from "../UpdateNotice.ts"

const usage = String.stripMargin(`
| Use only the Traits tools currently listed. When available, call evaluate after project changes and before reporting completion. Follow evaluate’s guidance to resolve new violations, including metatrait findings, and recheck until no actionable findings remain. Call reflect once for each user message or review comment when listed. Skip replies that only accept or decline a pending trait proposal. For mixed replies, reflect only on new feedback. Describe the practice, alternative, rationale and limits supported by the feedback, with the reviewed code as an example. Review each returned draft against the conversation before calling proposeTrait. Never treat a recommendation as approval. When the user authorizes a trait change, call evolve with the reason, then evaluate if available. Relay spending warnings to the user. Follow returned prompt instructions using your interactive question UI. Call setAllowance only to submit an explicit answer to a pending prompt or when explicitly asked to resume Traits or clear or configure missing prices. If a tool disappears, do not retry it.
`)

export const instructions = Effect.gen(function* () {
  const notice = yield* UpdateNotice.UpdateNotice
  const update = Option.map(notice, (message) => `Warning: ${message}`)
  const problem = yield* Preflight.run.pipe(
    Effect.as(Option.none<string>()),
    Effect.catch(({ message }) =>
      Effect.succeedSome(
        `Traits cannot run until its setup is fixed. Tell the user now, before any other work, and fix what you can. evaluate checks the setup again on every call.\n\n${message}`
      )
    )
  )
  return Array.join([...Array.getSomes([update, problem]), usage], "\n\n")
}).pipe(Effect.withSpan("Mcp.instructions"))
