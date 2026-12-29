import { Context, Effect, Layer, Match, Option, Ref, Schema as S, Semaphore, type Types } from "effect"
import { McpSchema } from "effect/ai"
import { SecureRandom } from "effect/crypto"

import {
  AllowanceChangedError,
  AllowanceError,
  AllowanceErrorReason,
  AllowanceStore,
  type Balance,
  tooLarge
} from "../Allowance/index.ts"
import { reportsCost } from "../Provider/index.ts"
import { Money } from "../schema/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as Elicitation from "./Elicitation.ts"
import * as AllowanceInit from "./Elicitations/AllowanceInit.ts"
import * as AllowanceTopOff from "./Elicitations/AllowanceTopOff.ts"
import * as AllowanceUncapped from "./Elicitations/AllowanceUncapped.ts"

/** The user's answer to a prompt for funding. */
export type AmountChoice = typeof AmountChoice.Type
export const AmountChoice = S.TaggedUnion({
  /** Raise the limit by a USD amount, or -1 for unlimited. */
  Fund: { value: Money.UsdLimit },
  /** Decline funding, pausing paid work. */
  Decline: {},
  /** Dismiss the prompt without changing anything. */
  Cancel: {}
})

/** A client's answer to the prompt identified by its request. */
export type AllowanceAnswer = typeof AllowanceAnswer.Type
export const AllowanceAnswer = S.Struct({
  requestId: S.NonEmptyString,
  choice: AmountChoice
})

/** What became of an allowance request: a prompt to answer, a setting applied, or the resulting availability. */
export type AllowanceOutcome = typeof AllowanceOutcome.Type
export const AllowanceOutcome = S.TaggedUnion({
  InputRequired: { requestId: S.String, instructions: S.String },
  Available: {},
  Declined: {},
  Cancelled: {},
  Exhausted: {},
  Inherited: {}
})

/** Who was asked, and the allowance they were shown. */
export interface PromptContext {
  readonly clientId: number
  readonly balance: Balance.Balance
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

export const layer = Effect.all(
  {
    prompts: Semaphore.make(1),
    cancelled: Ref.make(false),
    open: Ref.make(Option.none<OpenPrompt>())
  },
  { concurrency: 1 }
).pipe(Layer.effect(PromptSession))

const exclusive = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { prompts } = yield* PromptSession
    return yield* prompts.withPermit(effect)
  })

const checkAvailability = Effect.gen(function* () {
  const { nested } = yield* TraitsSession.TraitsSession
  const { cancelled, open } = yield* PromptSession
  const balance = yield* AllowanceStore.status
  if (balance.paused) {
    return { state: "paused" } as const
  }
  if (balance.available !== 0) {
    yield* Ref.set(open, Option.none())
    yield* Ref.set(cancelled, false)
    return { state: "active" } as const
  }
  if (nested || (yield* Ref.get(cancelled))) {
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
  return yield* Ref.get(open).pipe(Effect.map(Option.filter((asked) => asked.context.clientId === clientId)))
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
  const { provider } = (yield* CurrentTraitsConfig).models.decision
  if (!reportsCost[provider] && choice.value !== Money.Unlimited) {
    return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Uncapped.make({ provider }) })
  }
  const amount = yield* Money.increase(limit, choice.value).pipe(Effect.mapError(tooLarge))
  return yield* AllowanceStore.set(limit, amount).pipe(
    Effect.catchTags({ AllowanceChangedError: () => Effect.void }),
    Effect.andThen(latestOutcome)
  )
})

const unchanged = (previous: Balance.Balance, current: Balance.Balance) =>
  previous.limit === current.limit && previous.paused === current.paused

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
  const asked = yield* openAmount(clientId).pipe(Effect.map(Option.getOrUndefined))
  if (asked !== undefined && unchanged(asked.context.balance, balance)) {
    return asked.request
  }
  yield* Ref.set(open, Option.none())
  const { limit } = balance
  const { provider } = (yield* CurrentTraitsConfig).models.decision
  const capped = reportsCost[provider]
  const amount = limit === undefined ? AllowanceInit.request : AllowanceTopOff.request
  const result = yield* capped ? amount : AllowanceUncapped.request(provider)
  if (result.action === "client") {
    const details =
      !capped || limit === undefined
        ? ""
        : `\nCurrent weekly limit: ${Money.format(limit)} USD. Submit only the increase. -1 removes the limit.`
    return yield* delegate({
      context: { clientId, balance },
      instructions: `${Elicitation.text(result)}${details}`
    })
  }
  return yield* applyAnswer({
    balance,
    choice: Match.value(result).pipe(
      Match.discriminatorsExhaustive("action")({
        accept: ({ value }) => AmountChoice.cases.Fund.make({ value }),
        decline: () => AmountChoice.cases.Decline.make({}),
        cancel: () => AmountChoice.cases.Cancel.make({})
      })
    )
  })
})

/** Apply this client's answer to its open question. Fails if the question or the allowance changed since it was asked. */
export const submit = Effect.fn("AllowancePrompts.submit")(function* ({ requestId, choice }: AllowanceAnswer) {
  const { nested } = yield* TraitsSession.TraitsSession
  if (nested) {
    return AllowanceOutcome.cases.Inherited.make({})
  }
  const { open } = yield* PromptSession
  const { clientId } = yield* McpSchema.McpServerClient
  const asked = yield* Ref.get(open).pipe(Effect.map(Option.getOrUndefined))
  if (asked === undefined || asked.context.clientId !== clientId || asked.request.requestId !== requestId) {
    return yield* AllowanceChangedError.make({})
  }
  const { balance } = asked.context
  yield* Ref.set(open, Option.none())
  const latest = yield* AllowanceStore.status
  if (!unchanged(balance, latest)) {
    return yield* AllowanceChangedError.make({})
  }
  if (latest.available !== 0) {
    return yield* AllowanceChangedError.make({})
  }
  return yield* applyAnswer({ balance, choice })
}, exclusive)

/** Recheck funding after an unfunded pass and prompt only if this session can raise the limit. */
export const requestFunding = exclusive(
  Effect.gen(function* () {
    const current = yield* checkAvailability
    if (current.state === "active") {
      return AllowanceOutcome.cases.Available.make({})
    }
    if (current.state === "prompt") {
      return yield* prompt(current.balance)
    }
    return AllowanceOutcome.cases.Exhausted.make({})
  })
)

/** Lift the pause, offering to fund an unset or exhausted limit first. */
export const resume = exclusive(
  Effect.gen(function* () {
    const { nested } = yield* TraitsSession.TraitsSession
    if (nested) {
      return AllowanceOutcome.cases.Inherited.make({})
    }
    const { cancelled, open } = yield* PromptSession
    const balance = yield* AllowanceStore.status
    const { available, limit, paused } = balance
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
  Effect.map((current) => current.state),
  Effect.orElseSucceed(() => "paused" as const)
)
