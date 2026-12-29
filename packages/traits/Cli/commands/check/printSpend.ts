import { Effect, Match, Number } from "effect"

import { Agent } from "../../../Agent/index.ts"
import { AllowanceStore, Spend } from "../../../Allowance/index.ts"
import { Money } from "../../../schema/index.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"

export const printSpend = Effect.gen(function* () {
  const verbose = yield* Verbose
  const spend = yield* AllowanceStore.sessionSpend
  const status = yield* AllowanceStore.status
  const spawned = yield* Agent.use((agent) => agent.wasSpawned)
  const weekly = Match.value(status).pipe(
    Match.when({ spend: { unpricedRequests: Number.isGreaterThan(0) } }, () => " · weekly cost incomplete"),
    Match.when(
      { limit: Money.Unlimited },
      ({ spend }) => ` · ${Money.formatCost(spend.cost)} used this week (unlimited)`
    ),
    Match.when(
      { limit: Match.number },
      ({ spend, limit }) => ` · ${Money.formatCost(spend.cost)} of ${Money.format(limit)} used this week`
    ),
    Match.orElse(() => "")
  )
  if (status.warning !== undefined) {
    yield* Display.diagnostic(`Warning: ${status.warning}`, true)
  }
  const footer = `${Spend.render(spend, verbose)}${spawned ? " + unknown agent costs" : ""}${weekly}`
  yield* Display.diagnostic(Display.styleStderr("dim", footer))
})
