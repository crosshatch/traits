import { Context, Data, Effect, Layer, Match, Option, pipe, Ref, Schema as S, Semaphore, type Types } from "effect"
import { McpSchema } from "effect/ai"
import { SecureRandom } from "effect/crypto"

import {
  AllowanceChangedError,
  AllowanceError,
  AllowanceErrorReason,
  AllowanceStore,
  Balance,
  tooLarge,
  UnpricedPolicy,
  unpricedWarning
} from "../Allowance/index.ts"
import { Money } from "../schema/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as Elicitation from "./Elicitation.ts"
import * as AllowanceInit from "./Elicitations/AllowanceInit.ts"
import * as AllowanceTopOff from "./Elicitations/AllowanceTopOff.ts"
import * as Unpriced from "./Elicitations/Unpriced.ts"

/** The user's answer to a prompt for funding. */
export type AmountChoice = typeof AmountChoice.Type
export const AmountChoice = S.TaggedUnion({
  /** Raise the limit by a USD amount, or -1 for unlimited. */
  Fund: {
    value: Money.UsdLimit,
    unpriced: UnpricedPolicy.annotateKey({
      description:
        "The missing-price policy the user explicitly selected with the amount. Omission preserves the current policy."
    }).pipe(S.optionalKey)
  },
  /** Decline funding, pausing paid work. */
  Decline: {},
  /** Dismiss the prompt without changing anything. */
  Cancel: {}
})

/** The user's answer to a prompt about missing prices. */
export type UnpricedChoice = typeof UnpricedChoice.Type
export const UnpricedChoice = S.TaggedUnion({
  /** Set the missing-price policy. */
  Policy: { unpriced: UnpricedPolicy },
  /** Acknowledge the pending missing prices once, when the prompt offers it. */
  Clear: {},
  /** Dismiss the prompt without changing anything. */
  Cancel: {}
})

/** The answer to whichever prompt is open, tagged by the prompt it answers. */
export type PromptAnswer = typeof PromptAnswer.Type
export const PromptAnswer = S.TaggedUnion({
  Amount: { choice: AmountChoice },
  Unpriced: { choice: UnpricedChoice }
})

/** A client's answer to the prompt identified by its request. */
export type AllowanceAnswer = typeof AllowanceAnswer.Type
export const AllowanceAnswer = S.Struct({
  requestId: S.NonEmptyString,
  prompt: PromptAnswer
})

/** What became of an allowance request: a prompt to answer, a setting applied, or the resulting availability. */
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
  readonly request: Types.ExtractTag<AllowanceOutcome, "InputRequired">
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
  const { cancelled, open } = yield* PromptSession
  const balance = yield* AllowanceStore.status
  if (balance.paused) {
    return { state: "paused" } as const
  }
  const blocked = Balance.blocked(balance)
  if (blocked === undefined) {
    yield* Ref.update(
      open,
      Option.filter(({ context }) => !pipe(context.subject, PromptSubject.$is("Amount")))
    )
    yield* Ref.set(cancelled, false)
    return { state: "active" } as const
  }
  if (blocked._tag === "Unpriced") {
    return { state: "unpriced" } as const
  }
  if (inherited || (yield* Ref.get(cancelled))) {
    return { state: "paused" } as const
  }
  return { state: "prompt", balance } as const
})

// Another worktree may have changed the limit while the form was open.
const latestOutcome = Effect.gen(function* () {
  const { cancelled } = yield* PromptSession
  const balance = yield* AllowanceStore.status
  if (balance.paused) {
    return AllowanceOutcome.cases.Declined.make({})
  }
  if (balance.available === 0) {
    return AllowanceOutcome.cases.Exhausted.make({})
  }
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

const applyAnswer = Effect.fnUntraced(function* ({
  balance,
  choice
}: {
  readonly balance: Balance.Balance
  readonly choice: AmountChoice
}) {
  const { cancelled } = yield* PromptSession
  const { limit } = balance
  if (choice._tag === "Cancel") {
    yield* Ref.set(cancelled, true)
    return AllowanceOutcome.cases.Cancelled.make({})
  }
  if (choice._tag === "Decline") {
    return yield* AllowanceStore.pause(limit).pipe(
      Effect.catchTags({ AllowanceChangedError: () => Effect.void }),
      Effect.andThen(latestOutcome)
    )
  }
  const amount = yield* Money.increase(limit, choice.value).pipe(Effect.mapError(tooLarge))
  return yield* AllowanceStore.configure({
    expected: balance,
    unpriced: choice.unpriced ?? balance.unpriced,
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
  if (Option.isSome(asked) && unchanged(asked.value.context.balance, balance)) {
    return asked.value.request
  }
  yield* Ref.set(open, Option.none())
  const { limit, unpriced } = balance
  const result = yield* limit === undefined ? AllowanceInit.request : AllowanceTopOff.request
  if (result.action === "client") {
    const details =
      limit === undefined
        ? ""
        : `\nCurrent weekly limit: ${Money.format(limit)} USD. Submit only the increase. -1 removes the limit.`
    return yield* delegate({
      context: { clientId, balance, subject: PromptSubject.Amount() },
      instructions: `${Elicitation.text(result)}${details}\nCurrent missing-price policy: ${unpriced}.`
    })
  }
  const choice = Match.value(result).pipe(
    Match.discriminatorsExhaustive("action")({
      accept: ({ value, unpriced }) =>
        AmountChoice.cases.Fund.make({ value, ...(unpriced !== undefined && { unpriced }) }),
      decline: () => AmountChoice.cases.Decline.make({}),
      cancel: () => AmountChoice.cases.Cancel.make({})
    })
  )
  return yield* applyAnswer({ balance, choice })
})

const applyUnpricedChoice = Effect.fnUntraced(function* ({
  balance,
  pending,
  choice
}: {
  readonly balance: Balance.Balance
  readonly pending: AllowanceStore.PendingUnpriced
  readonly choice: UnpricedChoice
}) {
  if (choice._tag === "Cancel") {
    return AllowanceOutcome.cases.Cancelled.make({})
  }
  if (choice._tag === "Clear") {
    if (pending.count === 0) {
      return yield* AllowanceChangedError.make({})
    }
    const count = yield* pending.clear
    return AllowanceOutcome.cases.UnpricedCleared.make({ count, warning: unpricedWarning })
  }
  yield* AllowanceStore.configure({ expected: balance, unpriced: choice.unpriced })
  return AllowanceOutcome.cases.PolicySet.make({ unpriced: choice.unpriced })
})

const promptUnpriced = Effect.fn("AllowancePrompts.promptUnpriced")(function* (balance: Balance.Balance) {
  const { open } = yield* PromptSession
  const { clientId } = yield* McpSchema.McpServerClient
  yield* Ref.set(open, Option.none())
  const pending = yield* AllowanceStore.pendingUnpriced
  const result = yield* Unpriced.request(balance.unpriced, pending.count)
  if (result.action === "client") {
    return yield* delegate({
      context: { clientId, balance, subject: PromptSubject.Unpriced({ pending }) },
      instructions: Elicitation.text(result)
    })
  }
  if (result.action !== "accept") {
    return AllowanceOutcome.cases.Cancelled.make({})
  }
  const { unpriced } = result.content
  const choice =
    unpriced === "clear" ? UnpricedChoice.cases.Clear.make({}) : UnpricedChoice.cases.Policy.make({ unpriced })
  return yield* applyUnpricedChoice({ balance, pending, choice })
})

/** Ask about missing prices without changing the limit or pause state. */
export const configureUnpriced = Effect.gen(function* () {
  const { inherited } = yield* TraitsSession.TraitsSession
  if (inherited) {
    return AllowanceOutcome.cases.Inherited.make({})
  }
  return yield* AllowanceStore.status.pipe(Effect.flatMap(promptUnpriced), exclusive)
})

/** Apply this client's answer to its open question. Fails if the question or the allowance changed since it was asked. */
export const submit = Effect.fn("AllowancePrompts.submit")(function* ({ requestId, prompt }: AllowanceAnswer) {
  const { inherited } = yield* TraitsSession.TraitsSession
  if (inherited) {
    return AllowanceOutcome.cases.Inherited.make({})
  }
  const { open } = yield* PromptSession
  const { clientId } = yield* McpSchema.McpServerClient
  const asked = yield* Ref.get(open)
  if (
    Option.isNone(asked) ||
    asked.value.context.clientId !== clientId ||
    asked.value.request.requestId !== requestId
  ) {
    return yield* AllowanceChangedError.make({})
  }
  const { balance, subject } = asked.value.context
  yield* Ref.set(open, Option.none())
  const latest = yield* AllowanceStore.status
  if (!unchanged(balance, latest)) {
    return yield* AllowanceChangedError.make({})
  }
  if (subject._tag === "Unpriced") {
    if (prompt._tag !== "Unpriced") {
      return yield* AllowanceChangedError.make({})
    }
    return yield* applyUnpricedChoice({ balance, pending: subject.pending, choice: prompt.choice })
  }
  if (prompt._tag !== "Amount" || latest.available !== 0 || latest.blockedByPrice) {
    return yield* AllowanceChangedError.make({})
  }
  return yield* applyAnswer({ balance, choice: prompt.choice })
}, exclusive)

/** Recheck funding after an unfunded pass and prompt only if this session can raise the limit. */
export const requestFunding = exclusive(
  Effect.gen(function* () {
    const current = yield* checkAvailability
    if (current.state === "active") {
      return AllowanceOutcome.cases.Available.make({})
    }
    if (current.state === "unpriced") {
      return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Unpriced.make({}) })
    }
    if (current.state === "prompt") {
      return yield* prompt(current.balance)
    }
    return AllowanceOutcome.cases.Exhausted.make({})
  })
)

/** Ask how to handle missing prices before offering to increase an exhausted limit. */
export const resume = exclusive(
  Effect.gen(function* () {
    const { inherited } = yield* TraitsSession.TraitsSession
    if (inherited) {
      return AllowanceOutcome.cases.Inherited.make({})
    }
    const { cancelled, open } = yield* PromptSession
    const balance = yield* AllowanceStore.status
    const { available, limit, paused, blockedByPrice } = balance
    if (blockedByPrice) {
      return yield* promptUnpriced(balance)
    }
    if (available === 0 || limit === undefined) {
      return yield* prompt(balance)
    }
    yield* Ref.set(open, Option.none())
    if (paused) {
      return yield* AllowanceStore.resume(limit).pipe(
        Effect.catchTags({ AllowanceChangedError: () => Effect.void }),
        Effect.andThen(latestOutcome)
      )
    }
    yield* Ref.set(cancelled, false)
    return AllowanceOutcome.cases.Available.make({})
  })
)

/** Whether paid work can start, needs a funding prompt first, or is paused. */
export const availability = checkAvailability.pipe(
  Effect.map(({ state }) => (state === "unpriced" ? ("paused" as const) : state)),
  Effect.orElseSucceed(() => "paused" as const)
)
