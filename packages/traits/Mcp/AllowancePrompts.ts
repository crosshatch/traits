import { Context, Data, Effect, Layer, Option, Ref, Schema as S, Semaphore, pipe } from "effect"
import { McpSchema } from "effect/ai"
import { SecureRandom } from "effect/crypto"

import {
  AllowanceChangedError,
  AllowanceError,
  AllowanceErrorReason,
  AllowanceStore,
  Balance,
  UnpricedPolicy,
  unpricedWarning
} from "../Allowance/index.ts"
import { Money } from "../schema/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as Elicitation from "./Elicitation.ts"
import * as AllowanceInit from "./Elicitations/AllowanceInit.ts"
import * as AllowanceTopOff from "./Elicitations/AllowanceTopOff.ts"
import * as Unpriced from "./Elicitations/Unpriced.ts"

export type AllowanceAnswer = typeof AllowanceAnswer.Type
export const AllowanceAnswer = S.Struct({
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

type PromptSubject = Data.TaggedEnum<{
  readonly Amount: {}
  readonly Unpriced: { readonly pending: AllowanceStore.PendingUnpriced }
}>
const PromptSubject = Data.taggedEnum<PromptSubject>()

/** Who was asked, about what, and the allowance they were shown. */
export interface PromptContext {
  readonly clientId: number
  readonly balance: Balance.Balance
  readonly subject: PromptSubject
}

/** A prompt handed to the client, bound to the context it was asked in. */
export interface OpenPrompt {
  readonly context: PromptContext
  readonly request: typeof AllowanceOutcome.cases.InputRequired.Type
}

/** The prompting state of one server session. Explicit declines are shared across worktrees through the allowance store instead. */
export class PromptSession extends Context.Service<
  PromptSession,
  {
    /** Lets one prompt run at a time. */
    readonly prompts: Semaphore.Semaphore
    /** Whether the user cancelled a funding prompt, which pauses only this session. */
    readonly cancelled: Ref.Ref<boolean>
    /** The prompt delegated to a client that still awaits an answer, if any. */
    readonly open: Ref.Ref<Option.Option<OpenPrompt>>
  }
>()("traits/Mcp/AllowancePrompts/PromptSession") {}

export const layer = Effect.gen(function* () {
  const prompts = yield* Semaphore.make(1)
  const cancelled = yield* Ref.make(false)
  const open = yield* Ref.make(Option.none<OpenPrompt>())
  return { prompts, cancelled, open }
}).pipe(Layer.effect(PromptSession))

const exclusive = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { prompts } = yield* PromptSession
    return yield* prompts.withPermit(effect)
  })

const checkAvailability = Effect.gen(function* () {
  const { inherited } = yield* TraitsSession.TraitsSession
  const { cancelled } = yield* PromptSession
  const balance = yield* AllowanceStore.status
  if (balance.paused) return { state: "paused" } as const
  const blocked = Balance.blocked(balance)
  if (blocked === undefined) return { state: "active" } as const
  if (blocked._tag === "Unpriced") return { state: "unpriced" } as const
  if (inherited || (yield* Ref.get(cancelled))) return { state: "paused" } as const
  return { state: "prompt", balance } as const
})

// Another worktree may have changed the limit while the form was open.
const latestOutcome = Effect.gen(function* () {
  const { cancelled } = yield* PromptSession
  const latest = yield* AllowanceStore.status
  if (latest.paused) return AllowanceOutcome.cases.Declined.make({})
  if (latest.available === 0) return AllowanceOutcome.cases.Exhausted.make({})
  yield* Ref.set(cancelled, false)
  return AllowanceOutcome.cases.Available.make({})
})

const openAmount = Effect.fnUntraced(function* (clientId: number) {
  const { open } = yield* PromptSession
  const asked = yield* Ref.get(open)
  return Option.filter(
    asked,
    ({ context }) => context.clientId === clientId && pipe(context.subject, PromptSubject.$is("Amount"))
  )
})

/** The amount question delegated to this client that still awaits an answer, if any. */
export const pending = Effect.gen(function* () {
  const { clientId } = yield* McpSchema.McpServerClient
  const asked = yield* openAmount(clientId)
  return Option.isSome(asked) ? asked.value.request : undefined
})

const applyAnswer = Effect.fnUntraced(function* ({
  balance,
  value,
  unpriced
}: {
  readonly balance: Balance.Balance
  readonly value: Money.UsdLimit | "decline" | "cancel"
  readonly unpriced?: UnpricedPolicy | undefined
}) {
  const { cancelled } = yield* PromptSession
  const { limit } = balance
  if (value === "cancel") {
    yield* Ref.set(cancelled, true)
    return AllowanceOutcome.cases.Cancelled.make({})
  }
  if (value === "decline")
    return yield* AllowanceStore.pause(limit).pipe(
      Effect.catchTags({ AllowanceChangedError: () => Effect.void }),
      Effect.andThen(latestOutcome)
    )
  const amount = yield* Money.increase(limit, value).pipe(
    Effect.mapError(() => AllowanceError.make({ reason: AllowanceErrorReason.cases.TooLarge.make({}) }))
  )
  return yield* AllowanceStore.configure({
    expected: balance,
    unpriced: unpriced ?? balance.unpriced,
    limit: amount
  }).pipe(Effect.catchTags({ AllowanceChangedError: () => Effect.void }), Effect.andThen(latestOutcome))
})

const unchanged = (previous: Balance.Balance, current: Balance.Balance) =>
  previous.limit === current.limit && previous.paused === current.paused && previous.unpriced === current.unpriced

const delegate = Effect.fnUntraced(function* ({
  context,
  instructions
}: {
  readonly context: PromptContext
  readonly instructions: string
}) {
  const { open } = yield* PromptSession
  const request = AllowanceOutcome.cases.InputRequired.make({ requestId: SecureRandom.uuidV4Unsafe(), instructions })
  yield* Ref.set(open, Option.some({ context, request }))
  return request
})

const prompt = Effect.fn("AllowancePrompts.prompt")(function* (balance: Balance.Balance) {
  const { open } = yield* PromptSession
  const { clientId } = yield* McpSchema.McpServerClient
  const asked = yield* openAmount(clientId)
  if (Option.isSome(asked) && unchanged(asked.value.context.balance, balance)) return asked.value.request
  yield* Ref.set(open, Option.none())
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
  return yield* delegate({
    context: { clientId, balance, subject: PromptSubject.Amount() },
    instructions: `${Elicitation.text(result)}${details}\nCurrent missing-price policy: ${unpriced}.`
  })
})

const applyUnpricedChoice = Effect.fnUntraced(function* ({
  balance,
  pending,
  unpriced
}: {
  readonly balance: Balance.Balance
  readonly pending: AllowanceStore.PendingUnpriced
  readonly unpriced: UnpricedPolicy | "clear"
}) {
  if (unpriced === "clear") {
    if (pending.count === 0) return yield* AllowanceChangedError.make({})
    const count = yield* pending.clear
    return AllowanceOutcome.cases.UnpricedCleared.make({ count, warning: unpricedWarning })
  }
  yield* AllowanceStore.configure({ expected: balance, unpriced })
  return AllowanceOutcome.cases.PolicySet.make({ unpriced })
})

const promptUnpriced = Effect.fn("AllowancePrompts.promptUnpriced")(function* (balance: Balance.Balance) {
  const { open } = yield* PromptSession
  const { clientId } = yield* McpSchema.McpServerClient
  yield* Ref.set(open, Option.none())
  const pending = yield* AllowanceStore.pendingUnpriced
  const result = yield* Unpriced.request(balance.unpriced, pending.count)
  if (result.action === "client")
    return yield* delegate({
      context: { clientId, balance, subject: PromptSubject.Unpriced({ pending }) },
      instructions: Elicitation.text(result)
    })
  if (result.action !== "accept") return AllowanceOutcome.cases.Cancelled.make({})
  return yield* applyUnpricedChoice({ balance, pending, unpriced: result.content.unpriced })
})

/** Ask about missing prices without changing the limit or pause state. */
export const configureUnpriced = Effect.gen(function* () {
  const { inherited } = yield* TraitsSession.TraitsSession
  if (inherited) return AllowanceOutcome.cases.Inherited.make({})
  return yield* AllowanceStore.status.pipe(Effect.flatMap(promptUnpriced), exclusive)
})

/** Apply this client's answer to its open question. Fails if the question or the allowance changed since it was asked. */
export const submit = Effect.fn("AllowancePrompts.submit")(function* ({ requestId, value, unpriced }: AllowanceAnswer) {
  const { inherited } = yield* TraitsSession.TraitsSession
  if (inherited) return AllowanceOutcome.cases.Inherited.make({})
  const { open } = yield* PromptSession
  const { clientId } = yield* McpSchema.McpServerClient
  const asked = yield* Ref.get(open)
  if (Option.isNone(asked) || asked.value.context.clientId !== clientId || asked.value.request.requestId !== requestId)
    return yield* AllowanceChangedError.make({})
  const { balance, subject } = asked.value.context
  yield* Ref.set(open, Option.none())
  const latest = yield* AllowanceStore.status
  if (!unchanged(balance, latest) || (unpriced !== undefined && typeof value !== "number"))
    return yield* AllowanceChangedError.make({})
  if (value === "block" || value === "warn" || value === "clear") {
    if (subject._tag === "Amount") return yield* AllowanceChangedError.make({})
    return yield* applyUnpricedChoice({ balance, pending: subject.pending, unpriced: value })
  }
  if (subject._tag === "Unpriced") {
    if (value === "decline" || value === "cancel") return AllowanceOutcome.cases.Cancelled.make({})
    return yield* AllowanceChangedError.make({})
  }
  if (latest.available !== 0 || latest.blockedByPrice) return yield* AllowanceChangedError.make({})
  return yield* applyAnswer({ balance, value, unpriced })
}, exclusive)

/** Check funding before work. Prompt if needed unless the user declined or this session is inherited. */
export const ensureAvailable = exclusive(
  Effect.gen(function* () {
    const { cancelled, open } = yield* PromptSession
    const current = yield* checkAvailability
    if (current.state === "active") {
      yield* Ref.update(
        open,
        Option.filter(({ context }) => !pipe(context.subject, PromptSubject.$is("Amount")))
      )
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

/** Ask how to handle missing prices before offering to increase an exhausted limit. */
export const resume = exclusive(
  Effect.gen(function* () {
    const { inherited } = yield* TraitsSession.TraitsSession
    if (inherited) return AllowanceOutcome.cases.Inherited.make({})
    const { cancelled, open } = yield* PromptSession
    const balance = yield* AllowanceStore.status
    const { available, limit, paused, blockedByPrice } = balance
    if (blockedByPrice) return yield* promptUnpriced(balance)
    if (available === 0 || limit === undefined) return yield* prompt(balance)
    yield* Ref.set(open, Option.none())
    if (paused)
      return yield* AllowanceStore.resume(limit).pipe(
        Effect.catchTags({ AllowanceChangedError: () => Effect.void }),
        Effect.andThen(latestOutcome)
      )
    yield* Ref.set(cancelled, false)
    return AllowanceOutcome.cases.Available.make({})
  })
)

/** Whether paid work can start, needs a funding prompt first, or is paused. */
export const availability = checkAvailability.pipe(
  Effect.map(({ state }) => (state === "unpriced" ? ("paused" as const) : state)),
  Effect.orElseSucceed(() => "paused" as const)
)
