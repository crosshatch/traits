import { Effect, FileSystem, Layer, Semaphore, Stream } from "effect"
import { type McpSchema, McpServer, type Tool, Toolkit } from "effect/ai"

import { AllowanceStore, watchChanges } from "../Allowance/index.ts"
import { Database } from "../Database/index.ts"
import { Findings } from "../Review/index.ts"
import { TraitsSession } from "../TraitsSession.ts"
import * as ContextUtil from "../util/ContextUtil.ts"
import * as AllowancePrompts from "./AllowancePrompts.ts"
import * as Check from "./Check.ts"
import * as Dismiss from "./Dismiss.ts"
import * as Evolve from "./Evolve.ts"
import * as Inherit from "./Inherit.ts"
import * as Inspect from "./Inspect.ts"
import * as ProposeTraits from "./ProposeTraits.ts"
import * as Reflect from "./Reflect.ts"
import * as SetAllowance from "./SetAllowance.ts"
import { toolVisibility } from "./toolVisibility.ts"

export const toolkit = Toolkit.merge(
  Check.toolkit,
  Inspect.toolkit,
  Dismiss.toolkit,
  Evolve.toolkit,
  Inherit.toolkit,
  Reflect.toolkit,
  ProposeTraits.toolkit,
  SetAllowance.toolkit
)

type Services = Exclude<
  Tool.Requirements<(typeof toolkit.tools)[keyof typeof toolkit.tools]>,
  McpSchema.McpServerClient
>

const requests = McpServer.middleware<{ readonly provides: Services }>()(
  Effect.gen(function* () {
    // Finding IDs refer to the latest check, so a dismissal never runs beside one.
    const lock = yield* Semaphore.make(1)
    const context = yield* ContextUtil.pick(
      ...Check.dependencies,
      ...Dismiss.dependencies,
      ...Evolve.dependencies,
      ...Reflect.dependencies
    )
    return (effect, request) => {
      const run = Effect.provide(effect, context).pipe(Effect.provideService(AllowanceStore.RespectPause, true))
      return request.method === "tools/call" ? lock.withPermit(run) : run
    }
  })
)

export const layer = toolkit.pipe(
  McpServer.toolkit,
  Layer.provide(
    Layer.unwrap(
      Effect.gen(function* () {
        const context = yield* ContextUtil.pick(
          Database,
          FileSystem.FileSystem,
          TraitsSession,
          AllowancePrompts.PromptSession
        )
        const { nested } = yield* TraitsSession
        return toolVisibility({
          toolkit,
          state: AllowancePrompts.availability.pipe(Effect.provide(context)),
          rules: {
            check: (state) => state !== "paused",
            evolve: () => !nested,
            inherit: (state) => !nested && state !== "paused",
            proposeTraits: () => !nested,
            reflect: (state) => !nested && state === "active"
          },
          changes: watchChanges.pipe(Stream.unwrap, Stream.provide(context))
        })
      })
    )
  ),
  Layer.provide(requests.layer),
  Layer.provide(
    Layer.mergeAll(
      Check.layer,
      Inspect.layer,
      Dismiss.layer,
      Evolve.layer,
      Inherit.layer,
      Reflect.layer,
      ProposeTraits.layer,
      SetAllowance.layer
    ).pipe(Layer.provide(Findings.layer))
  ),
  Layer.provide(AllowancePrompts.layer)
)
