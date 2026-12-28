import { assert, describe, it } from "@effect/vitest"
import { Cause, Effect, Exit, FileSystem, PlatformError, Queue, Stream } from "effect"
import { TestClock } from "effect/testing"

import { watchFileChanges } from "../util/watchFileChanges.ts"

const withWatcher = (watch: FileSystem.FileSystem["watch"]) =>
  Effect.provideService(FileSystem.FileSystem, FileSystem.makeNoop({ watch }))

describe(watchFileChanges, () => {
  it.effect("signals readiness and forwards every change immediately", () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<FileSystem.WatchEvent>()
      const signals = yield* watchFileChanges("file").pipe(
        Stream.toQueue({ capacity: "unbounded" }),
        withWatcher((_, options) =>
          Stream.unwrap(
            Effect.gen(function* () {
              yield* Effect.sleep("10 millis")
              options?.onReady?.()
              yield* Queue.offer(events, { _tag: "Update", path: "file" })
              return Stream.fromQueue(events)
            })
          )
        )
      )
      yield* TestClock.adjust(9)
      const beforeReady = yield* Queue.clear(signals)
      assert.isEmpty(beforeReady)
      yield* TestClock.adjust(1)
      const signalsAtStartup = yield* Queue.clear(signals)
      assert.deepEqual(signalsAtStartup, [undefined, undefined])
    })
  )

  it.effect("exposes filesystem errors when installation fails", () =>
    Effect.gen(function* () {
      const denied = PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method: "watch" })
      const error = yield* watchFileChanges("file").pipe(
        Stream.runDrain,
        Effect.flip,
        withWatcher(() => Stream.fail(denied))
      )
      assert.strictEqual(error, denied)
    })
  )

  it.effect("propagates unexpected watcher defects", () =>
    Effect.gen(function* () {
      const defect = Object.assign(new Error("watcher failed"), { syscall: "watch" })
      const result = yield* watchFileChanges("file").pipe(
        Stream.runCollect,
        withWatcher((_, options) =>
          Stream.suspend(() => {
            options?.onReady?.()
            return Stream.die(defect)
          })
        ),
        Effect.exit
      )
      assert.isTrue(Exit.isFailure(result))
      if (Exit.isFailure(result)) {
        assert.strictEqual(Cause.squash(result.cause), defect)
      }
    })
  )
})
