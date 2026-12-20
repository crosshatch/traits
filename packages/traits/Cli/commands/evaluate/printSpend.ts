import { Effect, Ref } from "effect"

import { AgentSpawned } from "../../../Agent/Agent.ts"
import * as DecisionSpend from "../../../Allowance/DecisionSpend.ts"
import * as AllowanceStore from "../../../AllowanceStore/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"

export const printSpend = Effect.gen(function* () {
  const verbose = yield* Verbose
  const allowance = yield* AllowanceStore.AllowanceStore
  const spend = yield* allowance.sessionSpend
  const status = yield* allowance.status
  const agentSpawned = yield* AgentSpawned
  const spawned = yield* Ref.get(agentSpawned)
  const weekly =
    status.limit === undefined
      ? ""
      : ` · ${Format.count(status.used)} of ${Format.pluralize(status.limit, "token")} used this week`
  const footer = `${DecisionSpend.render(spend, verbose)}${spawned ? " + unknown agent costs" : ""}${weekly}`
  yield* Display.diagnostic(Display.styleStderr("dim", footer))
})
