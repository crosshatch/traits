import { and, count, eq, gt, sql, type SQLWrapper } from "drizzle-orm"
import { Clock, Config, Context, Effect, Layer } from "effect"

import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import { type AllowanceLimit, AllowanceError, AllowanceErrorReason, AllowanceWindow } from "../Allowance/index.ts"
import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { T } from "../Tables/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import { AllowanceChangedError } from "./AllowanceChangedError.ts"

export interface Balance {
  readonly limit: AllowanceLimit | undefined
  readonly used: number
  readonly available: number
  readonly spend: DecisionSpend.DecisionSpend
}

export class AllowanceStore extends Context.Service<
  AllowanceStore,
  {
    /** Read the current limit, spend over the last seven days, and remaining tokens across worktrees. */
    readonly status: Effect.Effect<Balance, Database.DatabaseError>
    /** Check the latest spend before starting work. Requests already in flight may still consume tokens. */
    readonly assertAvailable: Effect.Effect<void, AllowanceError | Database.DatabaseError>
    /** Save only if the limit still matches `expected` (undefined if unset). */
    readonly set: (
      expected: AllowanceLimit | undefined,
      tokens: AllowanceLimit
    ) => Effect.Effect<void, AllowanceChangedError | Database.DatabaseError>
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
    input: total(T.usage.input),
    output: total(T.usage.output),
    cost: total(T.usage.cost),
    unpriced: total(T.usage.unpriced)
  }
  const status = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    const [saved] = yield* db.select().from(T.allowances).where(eq(T.allowances.id, 1))
    const [usage] = yield* db
      .select(totals)
      .from(T.usage)
      .where(gt(T.usage.created, now - AllowanceWindow))
    const limit = saved?.tokens
    const spend = DecisionSpend.fromUsage(usage)
    const used = spend.inputTokens + spend.outputTokens
    const available = Math.max(0, (limit ?? 0) - used)
    return { limit, used, available, spend } satisfies Balance
  }).pipe(db.$client.withTransaction, Database.attempt, Effect.withSpan("AllowanceStore.status"))
  return AllowanceStore.of({
    status,
    assertAvailable: status.pipe(
      Effect.flatMap(({ available }) =>
        available > 0 ? Effect.void : AllowanceError.make({ reason: AllowanceErrorReason.cases.Exhausted.make({}) })
      )
    ),
    sessionSpend: Effect.gen(function* () {
      const [row] = yield* db.select(totals).from(T.usage).where(eq(T.usage.session, id)).pipe(Database.attempt)
      return DecisionSpend.fromUsage(row)
    }).pipe(Effect.withSpan("AllowanceStore.sessionSpend")),
    set: Effect.fn("AllowanceStore.set")(function* (expected, tokens) {
      const limit = { tokens, updated: yield* Clock.currentTimeMillis }
      const write =
        expected === undefined
          ? db
              .insert(T.allowances)
              .values({ id: 1, ...limit })
              .onConflictDoNothing()
          : db
              .update(T.allowances)
              .set(limit)
              .where(and(eq(T.allowances.id, 1), eq(T.allowances.tokens, expected)))
      const rows = yield* write.returning().pipe(Database.attempt)
      if (rows.length === 0) return yield* AllowanceChangedError.make({})
    }),
    record: Effect.fn("AllowanceStore.record")(function* (spend) {
      const created = yield* Clock.currentTimeMillis
      yield* db
        .insert(T.usage)
        .values({ session: id, created, ...DecisionSpend.toUsage(spend) })
        .pipe(Database.attempt)
    })
  })
}).pipe(Layer.effect(AllowanceStore))
