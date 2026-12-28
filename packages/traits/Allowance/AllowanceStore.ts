import { and, count, eq, gt, isNull, lte, max, min, sql, type SQL } from "drizzle-orm"
import { Clock, Context, Effect, Option, Schema as S, SchemaParser, Struct, Array } from "effect"

import * as Database from "../Database/index.ts"
import { Money } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as SqlUtil from "../util/SqlUtil.ts"
import { AllowanceChangedError } from "./AllowanceChangedError.ts"
import { AllowanceError, AllowanceErrorReason } from "./AllowanceError.ts"
import { AllowanceWindow } from "./AllowanceWindow.ts"
import * as Balance from "./Balance.ts"
import * as Spend from "./Spend.ts"
import type { UnpricedPolicy } from "./UnpricedPolicy.ts"

const decodeLimit = SchemaParser.decodeEffect(Money.UsdLimitFromNanodollars.pipe(S.NullishOr))
const StoredSpend = Spend.Spend.mapFields(Struct.assign({ cost: Money.UsdFromNanodollars }))
const decodeSpend = SchemaParser.decodeEffect(StoredSpend)

const readSpend = (row: typeof StoredSpend.Encoded | undefined) =>
  (row === undefined ? Spend.Spend.makeEffect({}) : decodeSpend(row)).pipe(Effect.mapError(Database.invalidData))

export interface PendingUnpriced {
  readonly count: number
  /** Only acknowledge the requests included in this snapshot. */
  readonly clear: Effect.Effect<number, Database.DatabaseError>
}

const totals = {
  requests: count(),
  tokens: { input: SqlUtil.sumOrZero(T.usage.input), output: SqlUtil.sumOrZero(T.usage.output) },
  cost: SqlUtil.sumOrZero(T.usage.cost),
  unpricedRequests: SqlUtil.sumOrZero(T.usage.unpriced)
}
/** Usage whose price is unknown and not yet acknowledged. */
const pending = and(gt(T.usage.unpriced, 0), eq(T.usage.acknowledged, false))!

/** Count the unacknowledged requests without a known price in the last seven days. */
export const pendingUnpriced: Effect.Effect<PendingUnpriced, Database.DatabaseError, Database.Database> = Effect.gen(
  function* () {
    const db = yield* Database.Database
    const now = yield* Clock.currentTimeMillis
    const [snapshot] = yield* db
      .select({ count: count(), last: max(T.usage.id), created: max(T.usage.created) })
      .from(T.usage)
      .where(and(pending, gt(T.usage.created, now - AllowanceWindow)))
    if (snapshot === undefined || snapshot.last === null || snapshot.created === null) {
      return { count: 0, clear: Effect.succeed(0) }
    }
    // The ID separates simultaneous requests. The timestamp excludes reused IDs after pruning.
    const clear = db
      .update(T.usage)
      .set({ acknowledged: true })
      .where(
        and(
          pending,
          lte(T.usage.id, snapshot.last),
          lte(T.usage.created, snapshot.created),
          gt(T.usage.created, now - AllowanceWindow)
        )
      )
      .returning({ id: T.usage.id })
      .pipe(
        Effect.map((rows) => rows.length),
        Database.attempt
      )
    return { count: snapshot.count, clear }
  }
).pipe(Database.attempt)

const read = Effect.gen(function* () {
  const db = yield* Database.Database
  const now = yield* Clock.currentTimeMillis
  const [saved] = yield* db.select().from(T.allowances).where(eq(T.allowances.id, 1))
  const [usage] = yield* db
    .select({ ...totals, oldest: min(T.usage.created), pending: sql<number>`count(*) filter (where ${pending})` })
    .from(T.usage)
    .where(gt(T.usage.created, now - AllowanceWindow))
  const limit = yield* decodeLimit(saved?.nanodollars).pipe(Effect.mapError(Database.invalidData))
  const spend = yield* readSpend(usage)
  const balance = yield* Balance.make({
    limit: limit ?? undefined,
    paused: saved?.paused ?? false,
    unpriced: saved?.unpriced ?? "block",
    spend,
    pending: usage?.pending ?? 0
  }).pipe(Effect.mapError(Database.invalidData))
  return { balance, oldest: Option.fromNullishOr(usage?.oldest) }
}).pipe(Database.transaction)

/** Read the current limit, spend over the last seven days, and remaining USD across worktrees. */
export const status = read.pipe(
  Effect.map(({ balance }) => balance),
  Effect.withSpan("AllowanceStore.status")
)

/** When the oldest counted usage expires while an exhausted limit blocks spending, which can restore availability without a write. */
export const nextExpiry = read.pipe(
  Effect.map(({ balance: { paused, limit, available }, oldest }) =>
    !paused && limit !== undefined && limit > 0 && available === 0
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
  const reason = Balance.blocked(balance)
  if (reason !== undefined) {
    return yield* AllowanceError.make({ reason })
  }
})

const save = Effect.fnUntraced(function* ({
  expectedLimit,
  paused,
  limit,
  unpriced,
  unchanged
}: {
  readonly expectedLimit: Money.UsdLimit | undefined
  readonly paused: boolean
  readonly limit?: Money.UsdLimit | undefined
  readonly unpriced?: UnpricedPolicy
  readonly unchanged?: SQL | undefined
}) {
  const db = yield* Database.Database
  const updated = yield* Clock.currentTimeMillis
  const values = {
    paused,
    ...(unpriced !== undefined && { unpriced }),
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
            setWhere: and(isNull(T.allowances.nanodollars), unchanged)!
          })
      : db
          .update(T.allowances)
          .set(values)
          .where(
            and(eq(T.allowances.id, 1), eq(T.allowances.nanodollars, Money.toNanodollars(expectedLimit)), unchanged)
          )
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

/** A policy-only change preserves both the limit and the pause state. */
export const configure = Effect.fn("AllowanceStore.configure")(
  ({
    expected,
    unpriced,
    limit
  }: {
    readonly expected: Balance.Balance
    readonly unpriced: UnpricedPolicy
    readonly limit?: Money.UsdLimit | undefined
  }) =>
    save({
      expectedLimit: expected.limit,
      paused: limit === undefined && expected.paused,
      limit,
      unpriced,
      unchanged: and(eq(T.allowances.unpriced, expected.unpriced), eq(T.allowances.paused, expected.paused))
    })
)

/** Record one completed model request against this session and the allowance. */
export const record = Effect.fn("AllowanceStore.record")(function* ({ tokens, cost, unpricedRequests }: Spend.Spend) {
  const db = yield* Database.Database
  const { id } = yield* TraitsSession.TraitsSession
  const created = yield* Clock.currentTimeMillis
  yield* db
    .insert(T.usage)
    .values({ session: id, created, ...tokens, cost: Money.toNanodollars(cost), unpriced: unpricedRequests })
    .pipe(Database.attempt)
})
