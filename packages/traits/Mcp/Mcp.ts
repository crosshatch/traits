import { Context, Effect, Layer, Semaphore } from "effect"
import { type McpSchema, McpServer, type Tool, Toolkit } from "effect/ai"

import * as Dispute from "./Dispute.ts"
import * as Evaluate from "./Evaluate.ts"
import * as Evolve from "./Evolve.ts"
import * as Findings from "./Findings.ts"

type Services = Exclude<
  Tool.Requirements<typeof Evaluate.Evaluate | typeof Dispute.Dispute | typeof Evolve.Evolve>,
  McpSchema.McpServerClient
>

export const layer = McpServer.toolkit(Toolkit.merge(Evaluate.toolkit, Dispute.toolkit, Evolve.toolkit)).pipe(
  Layer.provide(
    McpServer.middleware<{ readonly provides: Services }>()(
      Effect.gen(function* () {
        // An evaluation writes a cache snapshot. A dispute saved mid-evaluation could be overwritten.
        const lock = yield* Semaphore.make(1)
        const context = yield* Effect.context<Services>().pipe(
          Effect.map(Context.pick(...Evaluate.services, ...Dispute.services, ...Evolve.services))
        )
        return (effect) => lock.withPermit(Effect.provide(effect, context))
      })
    ).layer
  ),
  Layer.provide(Layer.mergeAll(Evaluate.layer, Dispute.layer, Evolve.layer).pipe(Layer.provide(Findings.layer)))
)
