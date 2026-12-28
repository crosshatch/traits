import { assert, describe, it } from "@effect/vitest"
import { Clock, Effect, Option, Queue, Ref, Stream } from "effect"
import { TestClock } from "effect/testing"

import { emitAtDeadlines } from "../util/emitAtDeadlines.ts"

describe(emitAtDeadlines, () => {
  it.effect("emits immediately, then at each deadline until none remains", () =>
    Effect.gen(function* () {
      const start = yield* Clock.currentTimeMillis
      const deadlines = yield* Ref.make([start + 10, start + 5, start + 30])
      const signals = yield* deadlines.pipe(
        Ref.modify(([head, ...rest]) => [Option.fromUndefinedOr(head), rest] as const),
        emitAtDeadlines,
        Stream.toQueue({ capacity: "unbounded" })
      )
      yield* TestClock.adjust(9)
      const immediate = yield* Queue.clear(signals)
      assert.lengthOf(immediate, 1)
      yield* TestClock.adjust(1)
      const dueAndPast = yield* Queue.clear(signals)
      assert.lengthOf(dueAndPast, 2)
      yield* TestClock.adjust(20)
      const last = yield* Queue.clear(signals)
      assert.lengthOf(last, 1)
    })
  )
})
