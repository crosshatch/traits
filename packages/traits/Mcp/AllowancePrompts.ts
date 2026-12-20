import { Context, Effect, Layer, Option, Ref, Schema as S, Semaphore } from "effect"
import type { McpSchema } from "effect/ai"

import { AllowanceLimit, AllowanceError, AllowanceErrorReason } from "../Allowance/index.ts"
import { AllowanceStore } from "../AllowanceStore/index.ts"
import type { DatabaseError } from "../Database/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as AllowanceInit from "./Elicitations/AllowanceInit.ts"
import * as AllowanceTopOff from "./Elicitations/AllowanceTopOff.ts"

export type AllowanceOutcome = typeof AllowanceOutcome.Type
export const AllowanceOutcome = S.TaggedUnion({
  Available: {},
  Declined: {},
  Exhausted: {},
  Inherited: {}
})

/**
 * Prompt policy is shared for the server session. Each tool call supplies its own client.
 * @effect-expect-leaking McpServerClient
 */
export class AllowancePrompts extends Context.Service<
  AllowancePrompts,
  {
    /** Check funding before work. Prompt if needed unless the user declined or this session is inherited. */
    readonly ensureAvailable: Effect.Effect<void, AllowanceError | DatabaseError, McpSchema.McpServerClient>
    /** Resume prompts at the user's request, asking for funding only if needed. Inherited sessions defer to the parent. */
    readonly request: Effect.Effect<AllowanceOutcome, AllowanceError | DatabaseError, McpSchema.McpServerClient>
  }
>()("traits/Mcp/AllowancePrompts") {}

export const layer = Effect.gen(function* () {
  const allowance = yield* AllowanceStore
  const { inherited } = yield* TraitsSession.TraitsSession
  const { Available, Declined, Exhausted, Inherited } = AllowanceOutcome.cases
  if (inherited) return { ensureAvailable: allowance.assertAvailable, request: Effect.succeed(Inherited.make({})) }

  const prompts = yield* Semaphore.make(1)
  const declined = yield* Ref.make(false)

  const request = Effect.gen(function* () {
    const { available, limit } = yield* allowance.status
    if (available > 0) return Available.make({})

    const amount = yield* limit === undefined ? AllowanceInit.request : AllowanceTopOff.request
    if (Option.isNone(amount)) return Declined.make({})

    const tokens = (limit ?? 0) + amount.value
    if (!S.is(AllowanceLimit)(tokens))
      return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.TooLarge.make({}) })
    yield* allowance.set(limit, tokens).pipe(Effect.catchTag("AllowanceChangedError", () => Effect.void))
    const latest = yield* allowance.status
    return latest.available > 0 ? Available.make({}) : Exhausted.make({})
  }).pipe(Effect.tap((result) => Ref.set(declined, AllowanceOutcome.guards.Declined(result))))

  const ensureAvailable = Effect.gen(function* () {
    if (yield* Ref.get(declined)) return yield* allowance.assertAvailable
    const result = yield* request
    if (!AllowanceOutcome.guards.Available(result))
      return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Exhausted.make({}) })
  }).pipe((effect) => prompts.withPermit(effect))

  return { ensureAvailable, request: prompts.withPermit(request) }
}).pipe(Layer.effect(AllowancePrompts))
