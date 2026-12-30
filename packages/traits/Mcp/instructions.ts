import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as String from "effect/String"

import * as Acquisition from "../Acquisition/index.ts"
import * as Preflight from "../Preflight/index.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import * as Format from "../util/Format.ts"

/** The rule for when to call reflect, which leads the server instructions and reflect's own description. */
export const reflectRule = "Call reflect first for every user message or review comment when available."

// oxlint-disable-next-line custom/no-single-use-module-bindings -- custom/strip-margin-multiline-text requires a variable.
const usage = String.stripMargin(`
|Screen each message once, before answering. When the message needs other tools, call reflect together with the first of them instead of waiting for its result. Include questions, corrections, requests for explanations and routine requests. Handle messages separately as they arrive, even mid-turn. Do not wait for implementation approval or combine messages. Skip only replies that accept or decline a pending trait proposal and messages that just say to proceed, retry or stop. Approval of a practice you suggested is feedback, however short: reflect on the practice. For mixed replies, reflect only on new feedback. Do not mention the call to the user unless it returns a draft, a warning or an error.
|Use only the Traits tools currently listed, and do not retry one that disappears. When a result has next, follow it.
|
|Describe the practice, alternative, rationale and limits supported by the feedback, with the reviewed code as an example. When reflect asks for a draft, draft the change from the conversation and submit it with proposeTraits. When several messages leave changes pending, propose them together in one call before your final answer. Never treat a recommendation as approval.
|
|When available, call check after project changes and before reporting completion. Settle new suspicions, including metatrait findings, and recheck until no actionable findings remain. Never weaken a trait to silence a finding. If blocked, report the unsettled findings and the specific blocker. When the user authorizes a trait change, call evolve with the reason, then check if available. When the user asks to turn Traits off, call disable. When enable is the only tool listed, Traits is off until the user asks for trait checking: then call enable.
|
|When the user asks to acquire, adopt or review traits from a submodule, a package or another directory, or traits from outside the project await review, call acquire.
`)

export const instructions = Effect.gen(function* () {
  const notice = yield* UpdateNotice.UpdateNotice
  const update = Option.map(notice, (message) => `Warning: ${message}`)
  const [{ issues, warnings }, status, behind] = yield* Effect.all(
    [
      Preflight.check,
      Acquisition.survey().pipe(Effect.provide(Preflight.layerConfiguration), Effect.option),
      Acquisition.outdated.pipe(
        Effect.provide(Preflight.layerConfiguration),
        Effect.orElseSucceed(() => Array.empty<Acquisition.OutdatedSubmodule>())
      )
    ],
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
      reflectRule,
      ...Array.getSomes([
        update,
        Array.isReadonlyArrayNonEmpty(issues)
          ? Option.some(
              `Traits cannot check files until its setup is fixed. Tell the user now, before any other work, and fix what you can. Each check verifies setup again. Restart the server after changing credentials or repairing the database.\n\n${Preflight.PreflightError.make({ issues }).message}`
            )
          : Option.none(),
        unreviewed
      ]),
      ...Array.map(
        behind,
        ({ submodule, branch, commits, traits }) =>
          `${submodule} is ${Format.pluralize(commits, "commit")} behind ${branch} of its repository, with ${Format.pluralize(traits, "trait file")} added, changed or removed. Tell the user. When they ask to update it, run git submodule update --remote ${submodule}, then review what changed with acquire.`
      ),
      ...Array.map(warnings, (warning) => `Warning: ${Preflight.describe(warning)}`),
      String.trim(usage)
    ],
    "\n\n"
  )
}).pipe(Effect.withSpan("Mcp.instructions"))
