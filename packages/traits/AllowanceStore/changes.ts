import { gt, gte, max, or, sql, type SQL } from "drizzle-orm"
import { Clock, Deferred, Effect, FileSystem, Path, Predicate, Stream } from "effect"

import type { Balance } from "../Allowance/Balance.ts"
import { AllowanceWindow } from "../Allowance/index.ts"
import * as Database from "../Database/index.ts"
import { Money } from "../schema/index.ts"
import { T } from "../Tables/index.ts"

export const watchChanges = Effect.fnUntraced(function* ({
  directory,
  status,
  pending
}: {
  readonly directory: string
  readonly status: Effect.Effect<Balance, Database.DatabaseError>
  readonly pending: SQL
}) {
  const db = yield* Database.Database
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const writes = Effect.gen(function* () {
    // Take the initial snapshot after the watcher can buffer concurrent writes.
    const ready = yield* Deferred.make<void>()
    return fs
      .watch(path.join(directory, Database.filename), {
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
})
