import { and, count, eq, gt, isNull } from "drizzle-orm"
import { Array, Clock, Effect, pipe, Schema as S, SchemaParser } from "effect"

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
/** Read the current limit, spend over the last seven days, and remaining USD across worktrees. */
export const status = Effect.gen(function* () {
  const db = yield* Database.Database
  const now = yield* Clock.currentTimeMillis
  const [saved] = yield* db.select().from(T.allowances).where(eq(T.allowances.id, 1))
  const [usage] = yield* db
    .select(totals)
    .from(T.usage)
    .where(gt(T.usage.created, now - AllowanceWindow))
  const limit = yield* pipe(
    saved?.nanodollars,
    SchemaParser.decodeEffect(Money.UsdLimitFromNanodollars.pipe(S.NullishOr)),
    Effect.mapError(Database.invalidData)
  )
  const spend = yield* readSpend(usage)
  return yield* Balance.make({ limit: limit ?? undefined, spend }).pipe(Effect.mapError(Database.invalidData))
}).pipe(Database.transaction, Effect.withSpan("AllowanceStore.status"))

/** Fails until a weekly limit has been chosen, so that the first tool call that needs funds asks for one. */
export const assertSet = Effect.gen(function* () {
  const { limit } = yield* status
  if (limit === undefined) {
    return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.NotSet.make({}) })
  }
})

/** Fails when the decision model's provider reports no prices and `limit` would be a cap above zero. */
export const assertCappable = Effect.fnUntraced(function* (limit: Money.UsdLimit) {
  const { provider } = (yield* CurrentTraitsConfig).models.decision
  if (!reportsCost[provider] && limit > 0) {
    return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Uncapped.make({ provider }) })
  }
})

/** Check the latest spend before starting paid work. In-flight requests may still incur charges. */
export const assertAvailable = Effect.gen(function* () {
  const balance = yield* status
  if (balance.available === 0) {
    return yield* AllowanceError.make({ reason: AllowanceErrorReason.cases.Exhausted.make({}) })
  }
  if (balance.limit !== undefined) {
    yield* assertCappable(balance.limit)
  }
})

/** Save only if the limit still matches `expectedLimit` (undefined if unset). */
export const set = Effect.fn("AllowanceStore.set")(function* (
  expectedLimit: Money.UsdLimit | undefined,
  limit: Money.UsdLimit
) {
  const db = yield* Database.Database
  const updated = yield* Clock.currentTimeMillis
  const values = { nanodollars: Money.toNanodollars(limit), updated }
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
