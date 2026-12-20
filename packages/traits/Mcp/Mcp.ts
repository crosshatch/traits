import { Effect, Layer, Semaphore } from "effect"
import { type McpSchema, McpServer, type Tool, Toolkit } from "effect/ai"

import * as ContextUtil from "../util/ContextUtil.ts"
import * as AllowancePrompts from "./AllowancePrompts.ts"
import * as Dismiss from "./Dismiss.ts"
import * as Evaluate from "./Evaluate.ts"
import * as Evolve from "./Evolve.ts"
import * as Findings from "./Findings.ts"
import * as Inspect from "./Inspect.ts"
import * as RequestAllowance from "./RequestAllowance.ts"

type Services = Exclude<
  Tool.Requirements<
    | typeof Evaluate.Evaluate
    | typeof Inspect.Inspect
    | typeof Dismiss.Dismiss
    | typeof Evolve.Evolve
    | typeof RequestAllowance.RequestAllowance
  >,
  McpSchema.McpServerClient
>

export const layer = McpServer.toolkit(
  Toolkit.merge(Evaluate.toolkit, Inspect.toolkit, Dismiss.toolkit, Evolve.toolkit, RequestAllowance.toolkit)
).pipe(
  Layer.provide(
    McpServer.middleware<{ readonly provides: Services }>()(
      Effect.gen(function* () {
        // Finding IDs refer to the latest evaluation, so a dismissal never runs beside one.
        const lock = yield* Semaphore.make(1)
        const context = yield* ContextUtil.pick(...Evaluate.services, ...Dismiss.services, ...Evolve.services)
        return (effect) => lock.withPermit(Effect.provide(effect, context))
      })
    ).layer
  ),
  Layer.provide(
    Layer.mergeAll(Evaluate.layer, Inspect.layer, Dismiss.layer, Evolve.layer, RequestAllowance.layer).pipe(
      Layer.provide([Findings.layer, AllowancePrompts.layer])
    )
  )
)
