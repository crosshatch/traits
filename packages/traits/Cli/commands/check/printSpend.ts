import * as Effect from "effect/Effect"
import * as SynchronizedRef from "effect/SynchronizedRef"

import { Agent } from "../../../Agent/index.ts"
import { Spend, SpendTally } from "../../../Decision/index.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"

export const printSpend = Effect.gen(function* () {
  const verbose = yield* Verbose
  const spend = yield* SpendTally.use(SynchronizedRef.get)
  const spawned = yield* Agent.use((agent) => agent.wasSpawned)
  const footer = `${Spend.render(spend, verbose)}${spawned ? " + unknown agent costs" : ""}`
  yield* Display.diagnostic(Display.styleStderr("dim", footer))
})
