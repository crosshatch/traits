import { and, count, eq, gt, isNull, lte, max, sql, type SQLWrapper } from "drizzle-orm"
import {
  Clock,
  Config,
  Context,
  Effect,
  Layer,
  Schema as S,
  type SchemaIssue,
  SchemaParser,
  type Stream,
  Struct
} from "effect"

import { type Balance, type Settings, make as makeBalance } from "../Allowance/Balance.ts"
import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import { AllowanceError, AllowanceErrorReason, AllowanceWindow, type UnpricedPolicy } from "../Allowance/index.ts"
import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { type UsdLimit, Unlimited, UsdFromNanodollars, toNanodollars } from "../schema/Usd.ts"
import { T } from "../Tables/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import { AllowanceChangedError } from "./AllowanceChangedError.ts"
import { watchChanges } from "./changes.ts"

export type { Balance } from "../Allowance/Balance.ts"

const invalidData = (issue: SchemaIssue.Issue) =>
  Database.DatabaseError.make({
    reason: Database.DatabaseErrorReason.cases.InvalidData.make({ cause: new S.SchemaError(issue) })
  })

const decodeLimit = SchemaParser.decodeEffect(S.NullishOr(S.Union([S.Literal(Unlimited), UsdFromNanodollars])))
const StoredSpend = DecisionSpend.DecisionSpend.mapFields(Struct.assign({ cost: UsdFromNanodollars }))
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
    readonly status: Effect.Effect<Balance, Database.DatabaseError>
    /** Recheck availability when the shared store changes or a rolling limit replenishes. */
    readonly changes: Stream.Stream<void>
    /** Check the latest spend before starting work. Requests already in flight may still incur charges. */
    readonly assertAvailable: Effect.Effect<void, AllowanceError | Database.DatabaseError>
    /** Pause paid MCP tools without changing the limit or usage. */
    readonly pause: (
      expected: UsdLimit | undefined
    ) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
    /** Resume paid MCP tools without changing the funded limit. */
    readonly resume: (expected: UsdLimit) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
    /** Save only if the limit still matches `expected` (undefined if unset). */
    readonly set: (
      expected: UsdLimit | undefined,
      limit: UsdLimit
    ) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
    /** A policy-only change preserves both the limit and the pause state. */
    readonly configure: (
      expected: Settings,
      unpriced: UnpricedPolicy,
      limit?: UsdLimit
    ) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
    readonly pendingUnpriced: Effect.Effect<PendingUnpriced, Database.DatabaseError>
    /** Decision model usage for this session, including child processes that inherited its ID. */
    readonly sessionSpend: Effect.Effect<DecisionSpend.DecisionSpend, Database.DatabaseError>
    /** Record one completed model request against this session and the shared allowance. */
    readonly record: (spend: DecisionSpend.DecisionSpend) => Effect.Effect<void, Database.DatabaseError>
  }
>()("traits/AllowanceStore/AllowanceStore") {}

/** Worktrees share the main checkout's allowance. The GitHub Action supplies an isolated directory per run. */
export const layer = Effect.gen(function* () {
  const { root, main } = yield* GitRoot
  const directory = yield* Config.NonEmptyString("TRAITS_ACTION_ALLOWANCE_DIR").pipe(Config.withDefault(main ?? root))
  const db = directory === root ? yield* Database.Database : yield* Database.openAt(directory)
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
    return yield* makeBalance(
      { limit: limit ?? undefined, paused: saved?.paused ?? false, unpriced: saved?.unpriced ?? "block" },
      spend,
      usage?.pending ?? 0
    ).pipe(Effect.mapError(invalidData))
  }).pipe(db.$client.withTransaction, Database.attempt, Effect.withSpan("AllowanceStore.status"))

  const save = Effect.fnUntraced(function* (
    expected: Pick<Settings, "limit"> | Settings,
    {
      paused,
      limit,
      unpriced
    }: { readonly paused: boolean; readonly limit?: UsdLimit; readonly unpriced?: UnpricedPolicy }
  ) {
    const unchanged =
      "paused" in expected
        ? and(eq(T.allowances.unpriced, expected.unpriced), eq(T.allowances.paused, expected.paused))
        : undefined
    const values = {
      paused,
      ...(unpriced !== undefined && { unpriced }),
      ...(limit !== undefined && { nanodollars: toNanodollars(limit) }),
      updated: yield* Clock.currentTimeMillis
    }
    const write =
      expected.limit === undefined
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
            .where(and(eq(T.allowances.id, 1), eq(T.allowances.nanodollars, toNanodollars(expected.limit)), unchanged))
    const rows = yield* write.returning().pipe(Database.attempt)
    if (rows.length === 0) return yield* AllowanceChangedError.make({})
  })

  const changes = yield* watchChanges(directory, status, pending).pipe(Effect.provideService(Database.Database, db))
  return AllowanceStore.of({
    status,
    pendingUnpriced,
    changes,
    assertAvailable: status.pipe(
      Effect.flatMap(({ available, blockedByPrice }) =>
        available !== 0
          ? Effect.void
          : AllowanceError.make({
              reason: blockedByPrice
                ? AllowanceErrorReason.cases.Unpriced.make({})
                : AllowanceErrorReason.cases.Exhausted.make({})
            })
      )
    ),
    sessionSpend: Effect.gen(function* () {
      const [row] = yield* db.select(totals).from(T.usage).where(eq(T.usage.session, id)).pipe(Database.attempt)
      return yield* readSpend(row)
    }).pipe(Effect.withSpan("AllowanceStore.sessionSpend")),
    pause: Effect.fn("AllowanceStore.pause")((expected) => save({ limit: expected }, { paused: true })),
    resume: Effect.fn("AllowanceStore.resume")((expected) => save({ limit: expected }, { paused: false })),
    set: Effect.fn("AllowanceStore.set")((expected, limit) => save({ limit: expected }, { limit, paused: false })),
    configure: Effect.fn("AllowanceStore.configure")((expected, unpriced, limit) =>
      save(expected, limit === undefined ? { paused: expected.paused, unpriced } : { paused: false, limit, unpriced })
    ),
    record: Effect.fn("AllowanceStore.record")(function* ({ tokens, cost, unpricedRequests }) {
      const created = yield* Clock.currentTimeMillis
      yield* db
        .insert(T.usage)
        .values({ session: id, created, ...tokens, cost: toNanodollars(cost), unpriced: unpricedRequests })
        .pipe(Database.attempt)
    })
  })
}).pipe(Layer.effect(AllowanceStore))
