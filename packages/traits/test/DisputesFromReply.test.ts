import { assert, describe, it } from "@effect/vitest"
import { Array, Duration, Effect, Layer, pipe, String, Runtime, Schema as S } from "effect"
import { AiError, DecisionModel } from "effect/ai"
import { CliError } from "effect/cli"

import * as Allowance from "../Allowance/index.ts"
import { DecisionPolicy } from "../Decision/DecisionPolicy.ts"
import { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as Report from "../Report/index.ts"
import { DisputeExtractionErrorReason } from "../Review/DisputeExtractionError.ts"
import * as Review from "../Review/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TempAllowance from "./TempAllowance.ts"

const config = Layer.effect(
  TraitsConfig.CurrentTraitsConfig,
  pipe({ models: { decision: "openai/example" } }, S.decodeEffect(TraitsConfig.TraitsConfig), Effect.orDie)
)

const findings = Effect.gen(function* () {
  const digest = String.repeat("a", 64)
  const file = {
    digest,
    traits: { example: { _tag: "Assessed", assessment: { segments: [{ applicability: 1, adherence: 0.1 }] } } }
  }
  const evaluation = yield* S.decodeUnknownEffect(Evaluation)({
    model: "openai/example",
    threshold: [0.45, 0.55],
    traits: [
      {
        file: { path: "traits/example.md", digest },
        trait: { name: "example", purpose: "Example", assertion: "Check." }
      }
    ],
    files: { "file.ts": file, "another.ts": file }
  })
  const report = Report.fromEvaluation(evaluation)
  assert.isDefined(report)
  return (count: number) =>
    Report.withFindingIds({ ...report, files: Array.take(report.files, count) }, evaluation).byId
})
const noExtraction = (amount?: number) =>
  Layer.merge(
    TempAllowance.layer(amount),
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
      const numbered = (yield* findings)(1)
      for (const reason of [
        AiError.RateLimitError.make({ retryAfter: Duration.hours(1) }),
        AiError.InvalidRequestError.make({}),
        AiError.ContentPolicyError.make({ description: "private input" }),
        AiError.InvalidResponseError.make({ description: "Malformed" }),
        AiError.UnknownError.make({})
      ] as const) {
        const cause = AiError.make({ module: "Test", method: "decide", reason })
        const error = yield* Review.disputesFromReply(numbered, "Evidence").pipe(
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
    }).pipe(Effect.provide([TempAllowance.layer(1_000_000), config]))
  )

  it.effect("skips extraction without eligible findings", () =>
    Effect.gen(function* () {
      const skipped = yield* Review.disputesFromReply(new Map(), "#1 is a false positive.")
      assert.isEmpty(skipped)
    }).pipe(Effect.provide([noExtraction(1), config]))
  )

  it.effect("rejects oversized requests before calling the model", () =>
    Effect.gen(function* () {
      const source = (yield* findings)(1)
      const policy = yield* DecisionPolicy
      const error = yield* Review.disputesFromReply(source, "A short reply.").pipe(
        Effect.provideService(DecisionPolicy, { ...policy, maxRequestTokens: 20 }),
        Effect.flip
      )
      assert.deepInclude(error, {
        _tag: "DisputeExtractionError",
        reason: DisputeExtractionErrorReason.cases.ReplyTooLarge.make({})
      })
    }).pipe(Effect.provide([noExtraction(1), config]))
  )

  it.effect("leaves findings unchanged when extraction has no allowance", () =>
    Effect.gen(function* () {
      const source = (yield* findings)(1)
      const result = yield* Review.disputesFromReply(source, "#1 is a false positive. Encoded value.").pipe(Effect.flip)
      assert.instanceOf(result, Allowance.AllowanceError)
      assert.strictEqual(result.reason._tag, "Exhausted")
      assert.strictEqual(Runtime.getErrorExitCode(result), 2)
      assert.strictEqual(CliError.getUserMessage(result), "The decision model allowance was exhausted.")
    }).pipe(Effect.provide([noExtraction(), config]))
  )

  it.effect("distinguishes cross-references from conflicting dispute targets", () =>
    Effect.gen(function* () {
      const numbered = (yield* findings)(1)
      const review = (line: string) => Review.disputesFromReply(numbered, line)
      const reason = "#1 False positive. As with #2 and #3, this is a Result constant, not an Effect."
      const accepted = yield* review(reason)
      assert.strictEqual(accepted[0]?.dispute.reason, reason)
      for (const line of [
        "#2 False positive. Same reason as #1.",
        "#1 and #2 are false positives. Both are constants.",
        "#1 False positive. This is a constant. #2 is a false positive too."
      ]) {
        const error = yield* Effect.flip(review(line))
        assert.deepInclude(error, { reason: DisputeExtractionErrorReason.cases.ConflictingIds.make({}) })
      }
    }).pipe(
      Effect.provide([
        TempAllowance.layer(1_000_000),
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
      const numbered = (yield* findings)(2)
      const answer = (probability: number) => ({
        _tag: "Classify" as const,
        label: "line1",
        probabilities: { line1: probability, none: 1 - probability }
      })
      const review = (probability: number) =>
        Review.disputesFromReply(numbered, "False positive because this is encoded test input.").pipe(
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
        _tag: "DisputeExtractionError",
        reason: DisputeExtractionErrorReason.cases.AmbiguousEvidence.make({})
      })
      const uncertain = yield* review(0.5)
      assert.lengthOf(uncertain, 1)
      assert.strictEqual(uncertain[0]?.file.path, "file.ts")
    }).pipe(Effect.provide([TempAllowance.layer(1_000_000), config]))
  )
})
