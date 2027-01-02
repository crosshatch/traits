import * as Context from "effect/Context"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as RcMap from "effect/RcMap"
import * as Schedule from "effect/Schedule"
import * as Semaphore from "effect/Semaphore"
import * as SqlClient from "effect/sql/SqlClient"

import * as Database from "../Database/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import findLock from "./findLock.sql"
import insertLock from "./insertLock.sql"
import releaseLock from "./releaseLock.sql"
import takeLock from "./takeLock.sql"

/** Locks by key, held by one holder at a time across every fiber and process sharing the database. */
export class ProjectLock extends Context.Service<
  ProjectLock,
  {
    /** Waits without limit for the lock on the key, then runs the effect while holding it. */
    readonly withLock: (
      key: string
    ) => <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E | Database.DatabaseError, R>
  }
>()("traits/ProjectLock/ProjectLock") {}

/** Holds a lock as a database row naming the holder's process. A waiter takes the lock once that process has died. */
export const layer = Effect.gen(function* () {
  const db = yield* SqlClient.SqlClient
  // The database cannot tell a waiter that a lock was released, so fibers of this process queue here, and are handed
  // the lock in turn as soon as it is released. Only the fiber at the head of a queue contends with other processes.
  const queues = yield* RcMap.make({ lookup: (_key: string) => Semaphore.make(1) })
  const claim = Effect.fnUntraced(
    function* (key: string, holder: string) {
      const next = { holder, pid: process.pid }
      const held = yield* Database.run(findLock, { key })
      if (held !== null && ProcessUtil.isAlive(held.pid)) {
        return false
      }
      // Each statement is atomic, so of the waiters that saw the lock free, one takes it.
      const claimLock =
        held === null
          ? Database.run(insertLock, { key, ...next })
          : Database.run(takeLock, { key, ...next, held: held.holder })
      return yield* claimLock.pipe(Effect.map((claimed) => claimed !== null))
    },
    Effect.provideService(SqlClient.SqlClient, db)
  )
  return ProjectLock.of({
    withLock: (key) => (effect) => {
      const holder = SecureRandom.uuidV4Unsafe()
      // Waiters never take a lock from a process that is alive, so one left behind would block them until this one exits.
      const release = Database.run(releaseLock, { key, holder }).pipe(
        Effect.provideService(SqlClient.SqlClient, db),
        Effect.retry({ times: 5, schedule: Schedule.exponential("25 millis") }),
        // The work is done by now, so failing here would report it as failed.
        Effect.catchTags({
          DatabaseError: (error) =>
            Effect.logWarning(
              `Could not release the lock on ${key}. Commands that need it will wait until this process exits. ${error.message}`
            )
        })
      )
      return Effect.acquireUseRelease(
        claim(key, holder).pipe(
          // SQLite can still be busy after its own timeout. Retry only the claim, never the protected work.
          Effect.retry({
            while: ({ reason }) => reason._tag === "Query" && reason.cause.reason._tag === "LockTimeoutError",
            times: 5,
            schedule: Schedule.exponential("25 millis").pipe(Schedule.jittered)
          }),
          // A waiter leaves little time between attempts at first, so that a short hold is soon noticed.
          Effect.repeat({
            until: (claimed) => claimed,
            schedule: Schedule.min([Schedule.exponential("1 millis"), Schedule.spaced("25 millis")])
          }),
          // A waiter can give up. One interrupted just as it took the lock gives it back.
          Effect.interruptible,
          Effect.onInterrupt(() => release)
        ),
        () => effect,
        () => release
      ).pipe(
        (locked) =>
          queues.pipe(
            RcMap.get(key),
            Effect.flatMap((queue) => queue.withPermit(locked))
          ),
        Effect.scoped,
        Effect.withSpan("ProjectLock.withLock", { attributes: { key } })
      )
    }
  })
}).pipe(Layer.effect(ProjectLock))
