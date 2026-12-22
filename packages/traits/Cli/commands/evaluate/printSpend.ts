import { Effect, Match, Number } from "effect"

import { Agent } from "../../../Agent/index.ts"
import * as DecisionSpend from "../../../Allowance/DecisionSpend.ts"
import * as AllowanceStore from "../../../AllowanceStore/index.ts"
import * as Usd from "../../../schema/Usd.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"

export const printSpend = Effect.gen(function* () {
  const verbose = yield* Verbose
  const allowance = yield* AllowanceStore.AllowanceStore
  const spend = yield* allowance.sessionSpend
  const status = yield* allowance.status
  const spawned = yield* Agent.use((agent) => agent.wasSpawned)
  const weekly = Match.value(status).pipe(
    Match.when({ spend: { unpricedRequests: Number.isGreaterThan(0) } }, () => " · weekly cost incomplete"),
    Match.when({ limit: Usd.Unlimited }, ({ spend }) => ` · ${Usd.format(spend.cost)} used this week (unlimited)`),
    Match.when(
      { limit: Match.number },
      ({ spend, limit }) => ` · ${Usd.format(spend.cost)} of ${Usd.format(limit)} used this week`
    ),
    Match.orElse(() => "")
  )
  if (status.warning !== undefined) yield* Display.diagnostic(`Warning: ${status.warning}`, true)
  const footer = `${DecisionSpend.render(spend, verbose)}${spawned ? " + unknown agent costs" : ""}${weekly}`
  yield* Display.diagnostic(Display.styleStderr("dim", footer))
})
