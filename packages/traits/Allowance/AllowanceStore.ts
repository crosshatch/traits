import { and, count, eq, gt, isNull, min } from "drizzle-orm"
import { Array, Clock, Context, Effect, Option, pipe, Schema as S, SchemaParser } from "effect"

import * as Database from "../Database/index.ts"
import { reportsCost } from "../Provider/index.ts"
import { Money } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as SqlUtil from "../util/SqlUtil.ts"
import { AllowanceChangedError } from "./AllowanceChangedError.ts"
import { AllowanceError, AllowanceErrorReason } from "./AllowanceError.ts"
import { AllowanceWindow } from "./AllowanceWindow.ts"
import * as Balance from "./Balance.ts"
import * as Spend from "./Spend.ts"

const readSpend = (row: typeof Spend.StoredSpend.Encoded | undefined) =>
  (row === undefined ? Spend.Spend.makeEffect({}) : pipe(row, SchemaParser.decodeEffect(Spend.StoredSpend))).pipe(
    Effect.mapError(Database.invalidData)
  )

const totals = {
  requests: count(),
  tokens: { input: SqlUtil.sumOrZero(T.usage.input), output: SqlUtil.sumOrZero(T.usage.output) },
  cost: SqlUtil.sumOrZero(T.usage.cost),
  unpricedRequests: SqlUtil.sumOrZero(T.usage.unpriced)
}
const read = Effect.gen(function* () {
  const db = yield* Database.Database
  const now = yield* Clock.currentTimeMillis
  const [saved] = yield* db.select().from(T.allowances).where(eq(T.allowances.id, 1))
  const [usage] = yield* db
    .select({ ...totals, oldest: min(T.usage.created) })
    .from(T.usage)
    .where(gt(T.usage.created, now - AllowanceWindow))
  const limit = yield* pipe(
    saved?.nanodollars,
    SchemaParser.decodeEffect(Money.UsdLimitFromNanodollars.pipe(S.NullishOr)),
    Effect.mapError(Database.invalidData)
  )
  const spend = yield* readSpend(usage)
  return yield* Balance.make({
    limit: limit ?? undefined,
    paused: saved?.paused ?? false,
    spend
  }).pipe(
    Effect.mapBoth({
      onFailure: Database.invalidData,
      onSuccess: (balance) => ({ balance, oldest: Option.fromNullishOr(usage?.oldest) })
    })
  )
}).pipe(Database.transaction)

/** Read the current limit, spend over the last seven days, and remaining USD across worktrees. */
export const status = read.pipe(
  Effect.map((status) => status.balance),
  Effect.withSpan("AllowanceStore.status")
)

/** When the oldest counted usage expires while an exhausted limit blocks spending, which can restore availability without a write. */
export const nextExpiry = read.pipe(
  Effect.map(({ balance, oldest }) =>
    !balance.paused && balance.limit !== undefined && balance.limit > 0 && balance.available === 0
      ? Option.map(oldest, (created) => created + AllowanceWindow)
      : Option.none()
  ),
  Effect.withSpan("AllowanceStore.nextExpiry")
)

/** Pausing paid MCP tools leaves explicit CLI invocations available. */
export const RespectPause = Context.Reference("traits/Allowance/RespectPause", { defaultValue: () => false })

/** Check the latest spend before starting paid work. In-flight requests may still incur charges. */
export const assertAvailable = Effect.gen(function* () {
  const balance = yield* status
  if (balance.paused && (yield* RespectPause)) {
    return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Paused.make({}) })
  }
  if (balance.available === 0) {
    return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Exhausted.make({}) })
  }
  const { provider } = (yield* CurrentTraitsConfig).models.decision
  if (!reportsCost[provider] && balance.limit !== Money.Unlimited) {
    return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Uncapped.make({ provider }) })
  }
})

const save = Effect.fnUntraced(function* ({
  expectedLimit,
  paused,
  limit
}: {
  readonly expectedLimit: Money.UsdLimit | undefined
  readonly paused: boolean
  readonly limit?: Money.UsdLimit | undefined
}) {
  const db = yield* Database.Database
  const updated = yield* Clock.currentTimeMillis
  const values = {
    paused,
    ...(limit !== undefined && { nanodollars: Money.toNanodollars(limit) }),
    updated
  }
  const write =
    expectedLimit === undefined
      ? db
          .insert(T.allowances)
          .values({ id: 1, ...values })
          .onConflictDoUpdate({
            target: T.allowances.id,
            set: values,
            setWhere: isNull(T.allowances.nanodollars)
          })
      : db
          .update(T.allowances)
          .set(values)
          .where(and(eq(T.allowances.id, 1), eq(T.allowances.nanodollars, Money.toNanodollars(expectedLimit))))
  const rows = yield* write.returning().pipe(Database.attempt)
  if (Array.isReadonlyArrayEmpty(rows)) {
    return yield* AllowanceChangedError.make({})
  }
})

/** Decision model usage for this session, including child processes that inherited its ID. */
export const sessionSpend = Effect.gen(function* () {
  const db = yield* Database.Database
  const { id } = yield* TraitsSession.TraitsSession
  const [row] = yield* db.select(totals).from(T.usage).where(eq(T.usage.session, id)).pipe(Database.attempt)
  return yield* readSpend(row)
}).pipe(Effect.withSpan("AllowanceStore.sessionSpend"))

/** Pause paid MCP tools without changing the limit or usage. */
export const pause = Effect.fn("AllowanceStore.pause")((expectedLimit: Money.UsdLimit | undefined) =>
  save({ expectedLimit, paused: true })
)

/** Resume paid MCP tools without changing the funded limit. */
export const resume = Effect.fn("AllowanceStore.resume")((expectedLimit: Money.UsdLimit) =>
  save({ expectedLimit, paused: false })
)

/** Save only if the limit still matches `expected` (undefined if unset). */
export const set = Effect.fn("AllowanceStore.set")((expectedLimit: Money.UsdLimit | undefined, limit: Money.UsdLimit) =>
  save({ expectedLimit, limit, paused: false })
)

/** Record one completed model request against this session and the allowance. */
export const record = Effect.fn("AllowanceStore.record")(function* (spend: Spend.Spend) {
  const db = yield* Database.Database
  const { id } = yield* TraitsSession.TraitsSession
  const created = yield* Clock.currentTimeMillis
  yield* db
    .insert(T.usage)
    .values({
      session: id,
      created,
      ...spend.tokens,
      cost: Money.toNanodollars(spend.cost),
      unpriced: spend.unpricedRequests
    })
    .pipe(Database.attempt)
})
