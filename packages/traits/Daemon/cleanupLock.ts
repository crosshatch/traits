import { Clock, Effect, FileSystem, Option, Predicate, Schedule } from "effect"

import { DaemonStartError } from "./DaemonClient.ts"
import { DaemonPaths } from "./DaemonPaths.ts"

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (cause) {
    // The process exists, but belongs to another user.
    return Predicate.hasProperty(cause, "code") && cause.code === "EPERM"
  }
}

/**
 * Holds an exclusive lock at a path until the caller's scope closes. It is taken only to remove a socket a crashed
 * daemon left behind, so that two processes that both find it cannot each remove it and listen, the second removing
 * the first one's socket. The lock holds the pid of its owner, so one left by a process that has died is broken.
 */
export const cleanupLock = (lock: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const { log } = yield* DaemonPaths
    const breakIfStale = Effect.gen(function* () {
      const content = yield* fs.readFileString(lock)
      const owner = Number.parseInt(content, 10)
      // A lock with no pid yet is either being written now or was left mid-write; only the latter grows old.
      const { mtime } = yield* fs.stat(lock)
      const now = yield* Clock.currentTimeMillis
      const stale = Number.isNaN(owner)
        ? now - Option.match(mtime, { onSome: (time) => time.getTime(), onNone: () => 0 }) > 2_000
        : !isAlive(owner)
      if (stale) yield* fs.remove(lock)
    }).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.void))
    const claim = fs.writeFileString(lock, `${process.pid}`, { flag: "wx" }).pipe(
      Effect.as(true),
      Effect.catchReason("PlatformError", "AlreadyExists", () => breakIfStale.pipe(Effect.as(false)))
    )
    yield* claim.pipe(
      Effect.repeat({ until: (held) => held, schedule: Schedule.spaced("25 millis") }),
      Effect.timeoutOrElse({
        duration: "3 seconds",
        orElse: () => Effect.fail(DaemonStartError.make({ reason: `Another process held ${lock} for too long.`, log }))
      })
    )
    yield* Effect.addFinalizer(() => fs.remove(lock).pipe(Effect.ignore))
  })
