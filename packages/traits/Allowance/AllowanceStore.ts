import { and, count, eq, gt, isNull, lte, max, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import {
  Clock,
  Context,
  Effect,
  Layer,
  Option,
  Schema as S,
  type SchemaIssue,
  SchemaParser,
  type Stream,
  Struct
} from "effect"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { Money } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import { AllowanceChangedError } from "./AllowanceChangedError.ts"
import { AllowanceError } from "./AllowanceError.ts"
import { AllowanceWindow } from "./AllowanceWindow.ts"
import * as Balance from "./Balance.ts"
import * as DecisionSpend from "./DecisionSpend.ts"
import type { UnpricedPolicy } from "./UnpricedPolicy.ts"
import { watchChanges } from "./watchChanges.ts"

const invalidData = (issue: SchemaIssue.Issue) =>
  Database.DatabaseError.make({
    reason: Database.DatabaseErrorReason.cases.InvalidData.make({ cause: new S.SchemaError(issue) })
  })

const decodeLimit = SchemaParser.decodeEffect(Money.UsdLimitFromNanodollars.pipe(S.NullishOr))
const StoredSpend = DecisionSpend.DecisionSpend.mapFields(Struct.assign({ cost: Money.UsdFromNanodollars }))
const decodeSpend = SchemaParser.decodeEffect(StoredSpend)

const readSpend = (row: typeof StoredSpend.Encoded | undefined) =>
  (row === undefined ? DecisionSpend.DecisionSpend.makeEffect({}) : decodeSpend(row)).pipe(Effect.mapError(invalidData))

export interface PendingUnpriced {
  readonly count: number
  /** Only acknowledge the requests included in this snapshot. */
  readonly clear: Effect.Effect<number, Database.DatabaseError>
}

export class AllowanceStore extends Context.Service<
  AllowanceStore,
  {
    /** Read the current limit, spend over the last seven days, and remaining USD across worktrees. */
    readonly status: Effect.Effect<Balance.Balance, Database.DatabaseError>
    /** Recheck availability when the shared store changes or a rolling limit replenishes. */
    readonly changes: Stream.Stream<void>
    /** Check the latest spend before starting work. Requests already in flight may still incur charges. */
    readonly assertAvailable: Effect.Effect<void, AllowanceError | Database.DatabaseError>
    /** Pause paid MCP tools without changing the limit or usage. */
    readonly pause: (
      expected: Money.UsdLimit | undefined
    ) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
    /** Resume paid MCP tools without changing the funded limit. */
    readonly resume: (expected: Money.UsdLimit) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
    /** Save only if the limit still matches `expected` (undefined if unset). */
    readonly set: (
      expected: Money.UsdLimit | undefined,
      limit: Money.UsdLimit
    ) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
    /** A policy-only change preserves both the limit and the pause state. */
    readonly configure: (params: {
      readonly expected: Balance.Settings
      readonly unpriced: UnpricedPolicy
      readonly limit?: Money.UsdLimit | undefined
    }) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
    /** Count the unacknowledged requests without a known price in the last seven days. */
    readonly pendingUnpriced: Effect.Effect<PendingUnpriced, Database.DatabaseError>
    /** Decision model usage for this session, including child processes that inherited its ID. */
    readonly sessionSpend: Effect.Effect<DecisionSpend.DecisionSpend, Database.DatabaseError>
    /** Record one completed model request against this session and the shared allowance. */
    readonly record: (spend: DecisionSpend.DecisionSpend) => Effect.Effect<void, Database.DatabaseError>
  }
>()("traits/Allowance/AllowanceStore") {}

/** Embedders can isolate spending from the checkout's assessment database. */
export class Storage extends Context.Service<
  Storage,
  {
    readonly directory: string
    readonly db: typeof Database.Database.Service
  }
>()("traits/Allowance/AllowanceStore/Storage") {}

/** By default, worktrees share the main checkout's allowance. */
export const layer = Effect.gen(function* () {
  const { root, main } = yield* GitRoot
  const storage = yield* Effect.serviceOption(Storage)
  const directory = Option.isSome(storage) ? storage.value.directory : (main ?? root)
  const db = yield* Option.match(storage, {
    onSome: ({ db }) => Effect.succeed(db),
    onNone: () => (directory === root ? Database.Database : Database.openAt(directory))
  })
  const { id } = yield* TraitsSession.TraitsSession
  const total = (column: SQLWrapper) => sql<number>`coalesce(sum(${column}), 0)`
  const totals = {
    requests: count(),
    tokens: { input: total(T.usage.input), output: total(T.usage.output) },
    cost: total(T.usage.cost),
    unpricedRequests: total(T.usage.unpriced)
  }
  const pending = and(gt(T.usage.unpriced, 0), eq(T.usage.acknowledged, false))!
  const pendingUnpriced = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    const [snapshot] = yield* db
      .select({ count: count(), last: max(T.usage.id), created: max(T.usage.created) })
      .from(T.usage)
      .where(and(pending, gt(T.usage.created, now - AllowanceWindow)))
    if (snapshot === undefined || snapshot.last === null || snapshot.created === null)
      return { count: 0, clear: Effect.succeed(0) }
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
  }).pipe(Database.attempt)
  const status = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    const [saved] = yield* db.select().from(T.allowances).where(eq(T.allowances.id, 1))
    const [usage] = yield* db
      .select({ ...totals, pending: sql<number>`count(*) filter (where ${pending})` })
      .from(T.usage)
      .where(gt(T.usage.created, now - AllowanceWindow))
    const limit = yield* decodeLimit(saved?.nanodollars).pipe(Effect.mapError(invalidData))
    const spend = yield* readSpend(usage)
    return yield* Balance.make({
      settings: { limit: limit ?? undefined, paused: saved?.paused ?? false, unpriced: saved?.unpriced ?? "block" },
      spend,
      pending: usage?.pending ?? 0
    }).pipe(Effect.mapError(invalidData))
  }).pipe(db.$client.withTransaction, Database.attempt, Effect.withSpan("AllowanceStore.status"))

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
    if (rows.length === 0) return yield* AllowanceChangedError.make({})
  })

  const changes = yield* watchChanges({ directory, status, pending }).pipe(Effect.provideService(Database.Database, db))
  return AllowanceStore.of({
    status,
    pendingUnpriced,
    changes,
    assertAvailable: status.pipe(
      Effect.map(Balance.blocked),
      Effect.flatMap((reason) => (reason === undefined ? Effect.void : AllowanceError.make({ reason })))
    ),
    sessionSpend: Effect.gen(function* () {
      const [row] = yield* db.select(totals).from(T.usage).where(eq(T.usage.session, id)).pipe(Database.attempt)
      return yield* readSpend(row)
    }).pipe(Effect.withSpan("AllowanceStore.sessionSpend")),
    pause: Effect.fn("AllowanceStore.pause")((expectedLimit) => save({ expectedLimit, paused: true })),
    resume: Effect.fn("AllowanceStore.resume")((expectedLimit) => save({ expectedLimit, paused: false })),
    set: Effect.fn("AllowanceStore.set")((expectedLimit, limit) => save({ expectedLimit, limit, paused: false })),
    configure: Effect.fn("AllowanceStore.configure")(({ expected, unpriced, limit }) =>
      save({
        expectedLimit: expected.limit,
        paused: limit === undefined && expected.paused,
        limit,
        unpriced,
        unchanged: and(eq(T.allowances.unpriced, expected.unpriced), eq(T.allowances.paused, expected.paused))
      })
    ),
    record: Effect.fn("AllowanceStore.record")(function* ({ tokens, cost, unpricedRequests }) {
      const created = yield* Clock.currentTimeMillis
      yield* db
        .insert(T.usage)
        .values({ session: id, created, ...tokens, cost: Money.toNanodollars(cost), unpriced: unpricedRequests })
        .pipe(Database.attempt)
    })
  })
}).pipe(Layer.effect(AllowanceStore))
