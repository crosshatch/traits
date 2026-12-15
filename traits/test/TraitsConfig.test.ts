import { NodeServices } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import { Clock, Duration, Effect, Fiber, FileSystem, Layer, Path, pipe, Result, Schema as S, String } from "effect"
import { AiError } from "effect/ai"
import { FetchHttpClient } from "effect/http"
import { TestClock } from "effect/testing"

import { ProjectPaths } from "../ProjectPaths.ts"
import * as TraitsConfig from "../TraitsConfig.ts"
import { TraitsContext } from "../TraitsContext.ts"

const effectUrl = new URL("../../node_modules/effect/dist/index.js", import.meta.url).href

it.effect(
  "defaults to bounded file reads and validates explicit concurrency overrides",
  Effect.fn("test.TraitsConfig.fileReadConcurrency")(function* () {
    const decode = S.decodeUnknownEffect(
      S.Struct({ fileReadConcurrency: TraitsConfig.TraitsConfig.fields.fileReadConcurrency })
    )
    const defaults = yield* decode({})
    expect(defaults.fileReadConcurrency).toBe(16)
    for (const fileReadConcurrency of [1, 8, 32, "unbounded"]) {
      const config = yield* decode({ fileReadConcurrency })
      expect(config.fileReadConcurrency).toBe(fileReadConcurrency)
    }
    for (const fileReadConcurrency of [0, -1, 1.5, Infinity, NaN, "16", null]) {
      const result = yield* decode({ fileReadConcurrency }).pipe(Effect.result)
      expect(Result.isFailure(result)).toBe(true)
    }
  })
)

it.effect(
  "accepts unbounded or positive integer decision concurrency while retaining the default",
  Effect.fn("test.TraitsConfig.decisionConcurrency")(function* () {
    const decode = S.decodeUnknownEffect(
      S.Struct({
        decisionConcurrency: TraitsConfig.TraitsConfig.fields.decisionConcurrency
      })
    )
    const defaults = yield* decode({})
    expect(defaults.decisionConcurrency).toBe(4)
    for (const decisionConcurrency of [1, 8, "unbounded"]) {
      const config = yield* decode({ decisionConcurrency })
      expect(config.decisionConcurrency).toBe(decisionConcurrency)
    }
    for (const decisionConcurrency of [0, -1, 1.5, Infinity, NaN, "8", "UNBOUNDED", null]) {
      const result = yield* pipe(decode({ decisionConcurrency }), Effect.result)
      expect(Result.isFailure(result)).toBe(true)
    }
  })
)

it.effect(
  "retries rate-limited decisions for a bounded time and leaves other failures alone",
  Effect.fn("test.TraitsConfig.rateLimit")(
    function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "traits-rate-limit-" }).pipe(Effect.flatMap(fs.realPath))
      yield* fs.writeFileString(
        path.join(root, "traits.ts"),
        String.stripMargin(`
        |import { Layer } from ${JSON.stringify(effectUrl)};
        |export default { layerDecisionModel: Layer.empty, layerLanguageModel: Layer.empty };
        `)
      )
      const { asDecision } = yield* TraitsContext.pipe(
        Effect.provide(
          TraitsConfig.layer.pipe(
            Layer.provide(Layer.succeed(ProjectPaths, { projectRoot: root, traitsDirectory: root }))
          )
        )
      )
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
        }).pipe(asDecision, Effect.result, Effect.forkChild)
        yield* TestClock.adjust("10 minutes")
        const result = yield* Fiber.join(fiber)
        return { attempts, result }
      })
      const limited = failure(AiError.RateLimitError.make({}))
      const recovered = yield* decide(limited, 2)
      expect(recovered.result).toEqual(Result.succeed("answered"))
      expect(recovered.attempts).toHaveLength(3)

      const exhausted = yield* decide(limited, Infinity)
      expect(exhausted.result).toEqual(Result.fail(limited))
      expect(exhausted.attempts).toHaveLength(6)

      const requested = yield* decide(failure(AiError.RateLimitError.make({ retryAfter: Duration.seconds(45) })), 1)
      expect(requested.result).toEqual(Result.succeed("answered"))
      expect(requested.attempts).toEqual([0, 45_000])

      for (const error of [
        failure(AiError.RateLimitError.make({ retryAfter: Duration.hours(1) })),
        failure(AiError.InvalidOutputError.make({ description: "Not a rate limit" }))
      ]) {
        const { attempts, result } = yield* decide(error, 1)
        expect(result).toEqual(Result.fail(error))
        expect(attempts).toEqual([0])
      }
    },
    Effect.provide([NodeServices.layer, FetchHttpClient.layer])
  )
)
