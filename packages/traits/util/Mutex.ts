import { DatabaseSync } from "node:sqlite"

import { Context, Effect, FileSystem, Layer, Path, Predicate, RcMap, Schedule, Schema as S, Semaphore } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

/** The lock could not be taken for a reason other than its being held. */
export class MutexError extends S.TaggedError<MutexError>()("MutexError", {
  key: S.String,
  cause: S.Defect()
}) {
  override get message() {
    return `The lock on ${this.key} could not be taken.`
  }
}

/** Locks by key, held by one holder at a time across every fiber and process sharing the directory. */
export class Mutex extends Context.Service<
  Mutex,
  {
    /**
     * Waits for the lock on the key, then runs the effect while holding it. There is no limit on the wait. The lock is
     * released when the effect ends or the process exits, however it exits.
     */
    readonly withLock: (key: string) => <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E | MutexError, R>
  }
>()("traits/util/Mutex") {}

/**
 * Keeps an empty SQLite database per key in a directory, and holds a lock by holding a write transaction on its
 * database. SQLite is what gives Node a file lock that the operating system releases when its holder dies, so a lock
 * never outlives its holder and needs no expiry. The databases are never removed, since a waiter may have one open.
 * The directory is .traits in the root given, and ignores itself in Git.
 */
export const layer = (root: string) =>
  Layer.effect(
    Mutex,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const crypto = yield* CryptoDigest.Digest
      const locks = path.join(root, ".traits")
      yield* fs.makeDirectory(locks, { recursive: true })
      yield* fs
        .writeFileString(path.join(locks, ".gitignore"), "*\n", { flag: "wx" })
        .pipe(Effect.catchReason("PlatformError", "AlreadyExists", () => Effect.void))
      // SQLite cannot tell a waiter that a lock was released, so fibers of this process queue here, and are handed the
      // lock in turn as soon as it is released. Only the fiber at the head of a queue contends with other processes.
      const queues = yield* RcMap.make({ lookup: (_key: string) => Semaphore.make(1) })
      return {
        withLock: (key) => (effect) =>
          Effect.acquireUseRelease(
            crypto.digestHex(CryptoDigest.sha256, new TextEncoder().encode(key)).pipe(
              Effect.flatMap((name) =>
                Effect.try({
                  // SQLite would otherwise block the thread while it waits for the lock.
                  try: () => new DatabaseSync(path.join(locks, `${name}.lock`), { timeout: 0 }),
                  catch: (cause) => MutexError.make({ key, cause })
                })
              )
            ),
            (database) =>
              Effect.try({
                try: () => database.exec("BEGIN IMMEDIATE"),
                catch: (cause) => MutexError.make({ key, cause })
              }).pipe(
                Effect.retry({
                  // The lock is held when the error is SQLITE_BUSY, or one of its extended codes, which share its low byte.
                  while: ({ cause }) =>
                    Predicate.hasProperty(cause, "errcode") &&
                    Predicate.isNumber(cause.errcode) &&
                    cause.errcode % 256 === 5,
                  // A waiter leaves little time between attempts at first, so that a short hold is soon noticed.
                  schedule: Schedule.min([Schedule.exponential("1 millis"), Schedule.spaced("25 millis")])
                }),
                Effect.andThen(effect)
              ),
            (database) => Effect.sync(() => database.close())
          ).pipe(
            (locked) =>
              queues.pipe(
                RcMap.get(key),
                Effect.flatMap((queue) => queue.withPermit(locked))
              ),
            Effect.scoped,
            Effect.withSpan("Mutex.withLock", { attributes: { key } })
          )
      }
    })
  )
