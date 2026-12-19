import { assert, it } from "@effect/vitest"
import { Clock, Duration, Effect, Fiber, Result } from "effect"
import { AiError } from "effect/ai"
import { TestClock } from "effect/testing"

import { retryRateLimited } from "../Decision/retryRateLimited.ts"

it.effect("retries only rate limits with bounded waits and attempts", () =>
  Effect.gen(function* () {
    const failure = (reason: AiError.AiErrorReason) =>
      AiError.AiError.make({ module: "Test", method: "decide", reason })
    // Fails the first `times` attempts, and reports when each attempt happened.
    const decide = Effect.fnUntraced(function* (error: AiError.AiError, times: number) {
      const attempts: Array<number> = []
      const start = yield* Clock.currentTimeMillis
      const fiber = yield* Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        attempts.push(now - start)
        return attempts.length <= times ? yield* error : "answered"
      }).pipe(retryRateLimited, Effect.result, Effect.forkChild)
      yield* TestClock.adjust("10 minutes")
      const result = yield* Fiber.join(fiber)
      return { attempts, result }
    })
    const limited = failure(AiError.RateLimitError.make({}))
    const recovered = yield* decide(limited, 2)
    assert.deepEqual(recovered.result, Result.succeed("answered"))
    assert.lengthOf(recovered.attempts, 3)

    const exhausted = yield* decide(limited, Infinity)
    assert.deepEqual(exhausted.result, Result.fail(limited))
    assert.lengthOf(exhausted.attempts, 6)

    const requested = yield* decide(failure(AiError.RateLimitError.make({ retryAfter: Duration.seconds(45) })), 1)
    assert.deepEqual(requested.result, Result.succeed("answered"))
    assert.deepEqual(requested.attempts, [0, 45_000])

    for (const error of [
      failure(AiError.RateLimitError.make({ retryAfter: Duration.hours(1) })),
      failure(AiError.InvalidOutputError.make({ description: "Not a rate limit" }))
    ]) {
      const { attempts, result } = yield* decide(error, 1)
      assert.deepEqual(result, Result.fail(error))
      assert.deepEqual(attempts, [0])
    }
  })
)
