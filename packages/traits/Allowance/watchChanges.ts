import { gt, gte, max, or, sql } from "drizzle-orm"
import { Clock, Deferred, Effect, FileSystem, Predicate, Stream } from "effect"

import * as Database from "../Database/index.ts"
import { Money } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import { pending, status } from "./AllowanceStore.ts"
import { AllowanceWindow } from "./AllowanceWindow.ts"

/** Signals when to recheck availability: when the database changes or a rolling limit replenishes. */
export const watchChanges = Effect.gen(function* () {
  const db = yield* Database.Database
  const fs = yield* FileSystem.FileSystem
  const writes = Effect.gen(function* () {
    // Take the initial snapshot after the watcher can buffer concurrent writes.
    const ready = yield* Deferred.make<void>()
    return fs
      .watch(db.$client.config.filename, {
        onReady: () => Deferred.doneUnsafe(ready, Effect.void)
      })
      .pipe(
        Stream.debounce("100 millis"),
        // Unsupported watchers still allow the initial timer and request-time checks.
        Stream.ignoreCause,
        Stream.ensuring(Deferred.succeed(ready, undefined)),
        Stream.merge(ready.pipe(Deferred.await, Stream.fromEffect))
      )
  }).pipe(Stream.unwrap)

  const waitForReplenishment = Effect.gen(function* () {
    const { paused, available, limit, blockedByPrice } = yield* status
    if (paused || available !== 0 || limit === undefined || limit <= 0) return yield* Effect.never

    // Count newest usage first. Once the row that reaches the limit expires,
    // all newer usage together costs less than the limit, even after an overshoot.
    const now = yield* Clock.currentTimeMillis
    const recent = db
      .select({
        created: T.usage.created,
        used: sql<number>`sum(${T.usage.cost}) over (order by ${T.usage.created} desc)`.as("used"),
        unpriced: sql<number>`case when ${pending} then 1 else 0 end`.as("unpriced")
      })
      .from(T.usage)
      .where(gt(T.usage.created, now - AllowanceWindow))
      .as("recent")
    const [row] = yield* db
      .select({ created: max(recent.created) })
      .from(recent)
      .where(or(gte(recent.used, Money.toNanodollars(limit)), blockedByPrice ? gt(recent.unpriced, 0) : undefined))
      .pipe(Database.attempt)
    if (Predicate.isNullish(row?.created)) return
    const current = yield* Clock.currentTimeMillis
    yield* Effect.sleep(Math.max(0, row.created + AllowanceWindow - current))
  })

  return writes.pipe(
    Stream.switchMap(() => Stream.fromEffect(waitForReplenishment).pipe(Stream.ignore, Stream.prepend([undefined])))
  )
}).pipe(Effect.withSpan("Allowance.watchChanges"))
