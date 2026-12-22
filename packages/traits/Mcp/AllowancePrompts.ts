import { Context, Effect, Layer, Ref, Schema as S, Semaphore } from "effect"
import { McpSchema } from "effect/ai"
import { SecureRandom } from "effect/crypto"

import { AllowanceError, AllowanceErrorReason, UnpricedPolicy, unpricedWarning } from "../Allowance/index.ts"
import { AllowanceChangedError, AllowanceStore, type Balance, type PendingUnpriced } from "../AllowanceStore/index.ts"
import type { DatabaseError } from "../Database/index.ts"
import { Money } from "../schema/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as Elicitation from "./Elicitation.ts"
import * as AllowanceInit from "./Elicitations/AllowanceInit.ts"
import * as AllowanceTopOff from "./Elicitations/AllowanceTopOff.ts"
import * as Unpriced from "./Elicitations/Unpriced.ts"

export const Answer = S.Struct({
  requestId: S.NonEmptyString,
  unpriced: UnpricedPolicy.annotateKey({
    description:
      "The missing-price policy explicitly selected with a USD amount. Omission preserves the current policy."
  }).pipe(S.optionalKey),
  value: S.Union([Money.UsdLimit, UnpricedPolicy, S.Literals(["decline", "cancel", "clear"])]).annotateKey({
    description:
      "The user’s answer to an amount prompt (USD, -1 for unlimited, decline or cancel) or a policy prompt (block, warn, clear if offered, or cancel)."
  })
})

export type AllowanceOutcome = typeof AllowanceOutcome.Type
export const AllowanceOutcome = S.TaggedUnion({
  InputRequired: { requestId: S.String, instructions: S.String },
  UnpricedCleared: { count: S.Int, warning: S.String },
  PolicySet: { unpriced: UnpricedPolicy },
  Available: {},
  Declined: {},
  Cancelled: {},
  Exhausted: {},
  Inherited: {}
})

/**
 * Explicit declines are shared across worktrees. Cancellation only pauses this session. Each tool call supplies its own client.
 * @effect-expect-leaking McpServerClient
 */
export class AllowancePrompts extends Context.Service<
  AllowancePrompts,
  {
    readonly availability: Effect.Effect<"active" | "prompt" | "paused">
    readonly pending: Effect.Effect<
      typeof AllowanceOutcome.cases.InputRequired.Type | undefined,
      never,
      McpSchema.McpServerClient
    >
    readonly submit: (
      answer: typeof Answer.Type
    ) => Effect.Effect<
      AllowanceOutcome,
      AllowanceChangedError | AllowanceError | DatabaseError,
      McpSchema.McpServerClient
    >
    /** Check funding before work. Prompt if needed unless the user declined or this session is inherited. */
    readonly ensureAvailable: Effect.Effect<void, AllowanceError | DatabaseError, McpSchema.McpServerClient>
    /** Ask about missing prices without changing the limit or pause state. */
    readonly configureUnpriced: Effect.Effect<
      AllowanceOutcome,
      AllowanceChangedError | AllowanceError | DatabaseError,
      McpSchema.McpServerClient
    >
    /** Ask how to handle missing prices before offering to increase an exhausted limit. */
    readonly resume: Effect.Effect<
      AllowanceOutcome,
      AllowanceChangedError | AllowanceError | DatabaseError,
      McpSchema.McpServerClient
    >
  }
>()("traits/Mcp/AllowancePrompts") {}

export const layer = Effect.gen(function* () {
  const allowance = yield* AllowanceStore
  const { inherited } = yield* TraitsSession.TraitsSession
  const prompts = yield* Semaphore.make(1)
  const cancelled = yield* Ref.make(false)

  const checkAvailability = Effect.gen(function* () {
    const balance = yield* allowance.status
    const { paused, available, blockedByPrice } = balance
    if (paused) return { state: "paused" } as const
    if (available !== 0) return { state: "active" } as const
    if (blockedByPrice) return { state: "unpriced" } as const
    if (inherited || (yield* Ref.get(cancelled))) return { state: "paused" } as const
    return { state: "prompt", balance } as const
  })

  // Another worktree may have changed the limit while the form was open.
  const outcomeAfter = Effect.fnUntraced(function* (write: ReturnType<typeof allowance.set>) {
    yield* write.pipe(Effect.catchTags({ AllowanceChangedError: () => Effect.void }))
    const latest = yield* allowance.status
    if (latest.paused) return AllowanceOutcome.cases.Declined.make({})
    if (latest.available === 0) return AllowanceOutcome.cases.Exhausted.make({})
    yield* Ref.set(cancelled, false)
    return AllowanceOutcome.cases.Available.make({})
  })

  // Bind the continuation to the client and the allowance the user was shown.
  let open:
    | {
        readonly clientId: number
        readonly balance: Balance
        readonly subject: "amount" | PendingUnpriced
        readonly request: typeof AllowanceOutcome.cases.InputRequired.Type
      }
    | undefined
  const pending = McpSchema.McpServerClient.useSync(({ clientId }) =>
    open?.clientId === clientId && open.subject === "amount" ? open.request : undefined
  )

  const applyAnswer = Effect.fnUntraced(function* ({
    balance,
    value,
    unpriced
  }: {
    readonly balance: Balance
    readonly value: Money.UsdLimit | "decline" | "cancel"
    readonly unpriced?: UnpricedPolicy | undefined
  }) {
    const { limit } = balance
    if (value === "cancel") {
      yield* Ref.set(cancelled, true)
      return AllowanceOutcome.cases.Cancelled.make({})
    }
    if (value === "decline") return yield* outcomeAfter(allowance.pause(limit))
    const amount = yield* Money.increase(limit, value).pipe(
      Effect.mapError(() => AllowanceError.make({ reason: AllowanceErrorReason.cases.TooLarge.make({}) }))
    )
    return yield* outcomeAfter(
      allowance.configure({ expected: balance, unpriced: unpriced ?? balance.unpriced, limit: amount })
    )
  })

  const unchanged = (previous: Balance, current: Balance) =>
    previous.limit === current.limit && previous.paused === current.paused && previous.unpriced === current.unpriced

  const delegate = ({
    clientId,
    balance,
    subject,
    instructions
  }: {
    readonly clientId: number
    readonly balance: Balance
    readonly subject: "amount" | PendingUnpriced
    readonly instructions: string
  }) => {
    const request = AllowanceOutcome.cases.InputRequired.make({ requestId: SecureRandom.uuidV4Unsafe(), instructions })
    open = { clientId, balance, subject, request }
    return request
  }

  const prompt = Effect.fn("AllowancePrompts.prompt")(function* (balance: Balance) {
    const { clientId } = yield* McpSchema.McpServerClient
    if (open?.clientId === clientId && open.subject === "amount" && unchanged(open.balance, balance))
      return open.request
    open = undefined
    const { limit, unpriced } = balance
    const result = yield* limit === undefined ? AllowanceInit.request : AllowanceTopOff.request
    if (result.action !== "client")
      return yield* result.action === "accept"
        ? applyAnswer({ balance, value: result.value, unpriced: result.unpriced })
        : applyAnswer({ balance, value: result.action })
    const details =
      limit === undefined
        ? ""
        : `\nCurrent weekly limit: ${Money.format(limit)} USD. Submit only the increase. -1 removes the limit.`
    return delegate({
      clientId,
      balance,
      subject: "amount",
      instructions: `${Elicitation.text(result)}${details}\nCurrent missing-price policy: ${unpriced}.`
    })
  })

  const applyUnpricedChoice = Effect.fnUntraced(function* ({
    balance,
    pending,
    unpriced
  }: {
    readonly balance: Balance
    readonly pending: PendingUnpriced
    readonly unpriced: UnpricedPolicy | "clear"
  }) {
    if (unpriced === "clear") {
      if (pending.count === 0) return yield* AllowanceChangedError.make({})
      const count = yield* pending.clear
      return AllowanceOutcome.cases.UnpricedCleared.make({ count, warning: unpricedWarning })
    }
    yield* allowance.configure({ expected: balance, unpriced })
    return AllowanceOutcome.cases.PolicySet.make({ unpriced })
  })

  const promptUnpriced = Effect.fn("AllowancePrompts.promptUnpriced")(function* (balance: Balance) {
    const { clientId } = yield* McpSchema.McpServerClient
    open = undefined
    const pending = yield* allowance.pendingUnpriced
    const result = yield* Unpriced.request(balance.unpriced, pending.count)
    if (result.action === "client")
      return delegate({ clientId, balance, subject: pending, instructions: Elicitation.text(result) })
    if (result.action !== "accept") return AllowanceOutcome.cases.Cancelled.make({})
    return yield* applyUnpricedChoice({ balance, pending, unpriced: result.content.unpriced })
  })

  const configureUnpriced = inherited
    ? Effect.succeed(AllowanceOutcome.cases.Inherited.make({}))
    : prompts.withPermit(Effect.flatMap(allowance.status, promptUnpriced))

  const submit = Effect.fn("AllowancePrompts.submit")(
    function* ({ requestId, value, unpriced }: typeof Answer.Type) {
      if (inherited) return AllowanceOutcome.cases.Inherited.make({})
      const { clientId } = yield* McpSchema.McpServerClient
      if (open?.clientId !== clientId || open.request.requestId !== requestId)
        return yield* AllowanceChangedError.make({})
      const { balance, subject } = open
      open = undefined
      const latest = yield* allowance.status
      if (!unchanged(balance, latest) || (unpriced !== undefined && typeof value !== "number"))
        return yield* AllowanceChangedError.make({})
      if (value === "block" || value === "warn" || value === "clear") {
        if (subject === "amount") return yield* AllowanceChangedError.make({})
        return yield* applyUnpricedChoice({ balance, pending: subject, unpriced: value })
      }
      if (subject !== "amount" && (value === "decline" || value === "cancel"))
        return AllowanceOutcome.cases.Cancelled.make({})
      if (subject !== "amount" || latest.available !== 0 || latest.blockedByPrice)
        return yield* AllowanceChangedError.make({})
      return yield* applyAnswer({ balance, value, unpriced })
    },
    (effect) => prompts.withPermit(effect)
  )

  const ensureAvailable = prompts.withPermit(
    Effect.gen(function* () {
      const current = yield* checkAvailability
      if (current.state === "active") {
        if (open?.subject === "amount") open = undefined
        return yield* Ref.set(cancelled, false)
      }
      if (current.state === "unpriced")
        return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Unpriced.make({}) })
      if (current.state === "prompt") {
        const result = yield* prompt(current.balance)
        if (AllowanceOutcome.guards.Available(result)) return
      }
      return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Exhausted.make({}) })
    })
  )

  const resume = prompts.withPermit(
    Effect.gen(function* () {
      if (inherited) return AllowanceOutcome.cases.Inherited.make({})
      const balance = yield* allowance.status
      const { available, limit, paused, blockedByPrice } = balance
      if (blockedByPrice) return yield* promptUnpriced(balance)
      if (available === 0 || limit === undefined) return yield* prompt(balance)
      open = undefined
      if (paused) return yield* outcomeAfter(allowance.resume(limit))
      yield* Ref.set(cancelled, false)
      return AllowanceOutcome.cases.Available.make({})
    })
  )

  const availability = checkAvailability.pipe(
    Effect.map(({ state }) => (state === "unpriced" ? ("paused" as const) : state)),
    Effect.orElseSucceed(() => "paused" as const)
  )
  return { ensureAvailable, resume, configureUnpriced, availability, pending, submit }
}).pipe(Layer.effect(AllowancePrompts))
