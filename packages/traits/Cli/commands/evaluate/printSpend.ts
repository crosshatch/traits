import { Effect, Match, Number, Ref } from "effect"

import { AgentSpawned } from "../../../Agent/Agent.ts"
import * as DecisionSpend from "../../../Allowance/DecisionSpend.ts"
import * as AllowanceStore from "../../../AllowanceStore/index.ts"
import { Unlimited } from "../../../schema/Usd.ts"
import { usd } from "../../../util/Usd.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"

export const printSpend = Effect.gen(function* () {
  const verbose = yield* Verbose
  const allowance = yield* AllowanceStore.AllowanceStore
  const spend = yield* allowance.sessionSpend
  const status = yield* allowance.status
  const agentSpawned = yield* AgentSpawned
  const spawned = yield* Ref.get(agentSpawned)
  const weekly = Match.value(status).pipe(
    Match.when({ spend: { unpricedRequests: Number.isGreaterThan(0) } }, () => " · weekly cost incomplete"),
    Match.when({ limit: Unlimited }, ({ spend }) => ` · ${usd.format(spend.cost)} used this week (unlimited)`),
    Match.when(
      { limit: Match.number },
      ({ spend, limit }) => ` · ${usd.format(spend.cost)} of ${usd.format(limit)} used this week`
    ),
    Match.orElse(() => "")
  )
  if (status.warning !== undefined) yield* Display.diagnostic(`Warning: ${status.warning}`, true)
  const footer = `${DecisionSpend.render(spend, verbose)}${spawned ? " + unknown agent costs" : ""}${weekly}`
  yield* Display.diagnostic(Display.styleStderr("dim", footer))
})
