import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Layer, pipe, Runtime, Schema as S } from "effect"
import { AiError, DecisionModel } from "effect/ai"
import { CliError } from "effect/cli"

import * as Budget from "../Budget/index.ts"
import { DecisionPolicy } from "../Decision/DecisionPolicy.ts"
import * as Report from "../Report/index.ts"
import { ExtractionErrorReason } from "../Review/ExtractionError.ts"
import * as Review from "../Review/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"

const config = Layer.effect(
  TraitsConfig.CurrentTraitsConfig,
  pipe({ models: { decision: "openai/example" } }, S.decodeEffect(TraitsConfig.TraitsConfig), Effect.orDie)
)

const report = pipe(
  {
    files: [{ path: "file.ts", violations: [{ trait: "example", adherence: 0.1, threshold: [0.45, 0.55] }] }],
    guidance: {}
  },
  S.decodeEffect(Report.Report)
)
const noExtraction = (amount = 1) =>
  Layer.merge(
    Budget.layer(amount),
    Layer.effect(
      DecisionModel.DecisionModel,
      DecisionModel.make({
        decide: () => Effect.die("Unexpected extraction")
      })
    )
  )

describe("dispute extraction", () => {
  it.effect("distinguishes provider failures during extraction", () =>
    Effect.gen(function* () {
      const source = yield* report
      const numbered = Report.withFindingIds(source)
      for (const reason of [
        AiError.RateLimitError.make({ retryAfter: Duration.hours(1) }),
        AiError.InvalidRequestError.make({}),
        AiError.ContentPolicyError.make({ description: "private input" }),
        AiError.InvalidResponseError.make({ description: "Malformed" }),
        AiError.UnknownError.make({})
      ] as const) {
        const cause = AiError.make({ module: "Test", method: "decide", reason })
        const error = yield* Review.extractDisputes(numbered, "Evidence").pipe(
          Effect.provide(
            Layer.effect(
              DecisionModel.DecisionModel,
              DecisionModel.make({
                decide: () => cause
              })
            )
          ),
          Effect.flip
        )
        assert.strictEqual(error, cause)
        if (reason._tag === "ContentPolicyError") {
          if (error._tag !== "AiError" || error.reason._tag !== "ContentPolicyError") {
            assert.fail("Expected a content policy error")
          }
          assert.strictEqual(error.reason.description, reason.description)
        }
      }
    }).pipe(Effect.provide([Budget.layer(1), config]))
  )

  it.effect("skips unnumbered findings and rejects ambiguous IDs before asking the model", () =>
    Effect.gen(function* () {
      const source = yield* report
      const reply = "#1 is a false positive. Encoded value."
      const skipped = yield* Review.extractDisputes(source, reply)
      assert.isEmpty(skipped)
      const [file] = Report.withFindingIds(source).files
      assert.isDefined(file)
      const error = yield* Review.extractDisputes(
        { ...source, files: [file, { ...file, path: "another.ts" }] },
        reply
      ).pipe(Effect.flip)
      assert.deepInclude(error, {
        _tag: "ExtractionError",
        reason: ExtractionErrorReason.cases.ConflictingIds.make({})
      })
    }).pipe(Effect.provide([noExtraction(), config]))
  )

  it.effect("rejects oversized requests before calling the model", () =>
    Effect.gen(function* () {
      const source = yield* report
      const policy = yield* DecisionPolicy
      const error = yield* Review.extractDisputes(Report.withFindingIds(source), "A short reply.").pipe(
        Effect.provideService(DecisionPolicy, { ...policy, maxRequestTokens: 20 }),
        Effect.flip
      )
      assert.deepInclude(error, { _tag: "ExtractionError", reason: ExtractionErrorReason.cases.ReplyTooLarge.make({}) })
    }).pipe(Effect.provide([noExtraction(), config]))
  )

  it.effect("leaves findings unchanged when extraction has no budget", () =>
    Effect.gen(function* () {
      const source = yield* report
      const result = yield* Review.extractDisputes(
        Report.withFindingIds(source),
        "#1 is a false positive. Encoded value."
      ).pipe(Effect.flip)
      assert.instanceOf(result, Budget.BudgetExhausted)
      assert.strictEqual(Runtime.getErrorExitCode(result), 2)
      assert.strictEqual(CliError.getUserMessage(result), "The evaluation budget was exhausted.")
    }).pipe(Effect.provide([noExtraction(0), config]))
  )

  it.effect("distinguishes cross-references from conflicting dispute targets", () =>
    Effect.gen(function* () {
      const source = yield* report
      const numbered = Report.withFindingIds(source)
      const review = (line: string) => Review.extractDisputes(numbered, line)
      const reason = "#1 False positive. As with #2 and #3, this is a Result constant, not an Effect."
      const accepted = yield* review(reason)
      assert.strictEqual(accepted[0]?.reason, reason)
      for (const line of [
        "#2 False positive. Same reason as #1.",
        "#1 and #2 are false positives. Both are constants.",
        "#1 False positive. This is a constant. #2 is a false positive too."
      ]) {
        const error = yield* Effect.flip(review(line))
        assert.deepInclude(error, { reason: ExtractionErrorReason.cases.ConflictingIds.make({}) })
      }
    }).pipe(
      Effect.provide([
        Budget.layer(1),
        config,
        Layer.effect(
          DecisionModel.DecisionModel,
          DecisionModel.make({
            decide: () =>
              Effect.succeed({
                answers: {
                  finding1: { _tag: "Classify" as const, label: "line1", probabilities: { line1: 1, none: 0 } }
                },
                usage: { inputTokens: 10, outputTokens: 2 }
              })
          })
        )
      ])
    )
  )

  it.effect("rejects reused evidence and leaves uncertain findings alone", () =>
    Effect.gen(function* () {
      const source = yield* report
      const [first] = source.files
      assert.isDefined(first)
      const second = { ...first, path: "another.ts" }
      const numbered = Report.withFindingIds({ ...source, files: [first, second] })
      const answer = (probability: number) => ({
        _tag: "Classify" as const,
        label: "line1",
        probabilities: { line1: probability, none: 1 - probability }
      })
      const review = (probability: number) =>
        Review.extractDisputes(numbered, "False positive because this is encoded test input.").pipe(
          Effect.provide(
            Layer.effect(
              DecisionModel.DecisionModel,
              DecisionModel.make({
                decide: () =>
                  Effect.succeed({
                    answers: { finding1: answer(1), finding2: answer(probability) },
                    usage: { inputTokens: 10, outputTokens: 2 }
                  })
              })
            )
          )
        )
      const ambiguous = yield* Effect.flip(review(1))
      assert.deepInclude(ambiguous, {
        _tag: "ExtractionError",
        reason: ExtractionErrorReason.cases.AmbiguousEvidence.make({})
      })
      const uncertain = yield* review(0.5)
      assert.lengthOf(uncertain, 1)
      assert.strictEqual(uncertain[0]?.path, first.path)
    }).pipe(Effect.provide([Budget.layer(1), config]))
  )
})
