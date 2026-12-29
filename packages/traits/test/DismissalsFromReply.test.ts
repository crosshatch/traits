import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { Array, Duration, Effect, Layer, pipe, Predicate, String, Runtime, Schema as S } from "effect"
import { AiError, DecisionModel } from "effect/ai"
import { CliError } from "effect/cli"

import * as Allowance from "../Allowance/index.ts"
import * as Check from "../Check/index.ts"
import { DecisionPolicy } from "../Decision/index.ts"
import * as Report from "../Report/index.ts"
import * as Review from "../Review/index.ts"
import { Money } from "../schema/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TestScores from "./TestScores.ts"

const config = Layer.effect(
  TraitsConfig.CurrentTraitsConfig,
  pipe({ models: { decision: "openrouter/example" } }, S.decodeEffect(TraitsConfig.TraitsConfig))
)

const findings = Effect.fnUntraced(function* (count: number) {
  const digest = String.repeat("a", 64)
  const file = {
    read: { _tag: "Read", digest },
    traits: {
      "traits/example.md": {
        _tag: "Assessed",
        assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
      }
    }
  }
  const checkResult = yield* pipe(
    {
      context: {
        model: "openrouter/example",
        threshold: [0.45, 0.55],
        traits: [
          {
            pin: { path: "traits/example.md", digest },
            content: { name: "example", purpose: "Example", assertion: "Check." }
          }
        ]
      },
      files: { "file.ts": file, "another.ts": file }
    },
    S.decodeUnknownEffect(Check.CheckResult)
  )
  const report = yield* Report.make(checkResult).pipe(Effect.provide(Report.FindingIdGenerator.layer))
  assert.isDefined(report)
  return Report.indexFindings({ report: { ...report, findings: Array.take(report.findings, count) }, checkResult })
})
const noExtraction = (amount?: Money.UsdLimit) =>
  Layer.merge(
    TempAllowance.layer(amount),
    Layer.effect(
      DecisionModel.DecisionModel,
      DecisionModel.make({
        decide: () => Effect.die("Unexpected extraction")
      })
    )
  )

describe("dismissal extraction", () => {
  it.effect("distinguishes provider failures during extraction", () =>
    Effect.gen(function* () {
      const numbered = yield* findings(1)
      for (const reason of [
        AiError.RateLimitError.make({ retryAfter: Duration.hours(1) }),
        AiError.InvalidRequestError.make({}),
        AiError.ContentPolicyError.make({ description: "private input" }),
        AiError.InvalidResponseError.make({ description: "Malformed" }),
        AiError.UnknownError.make({})
      ] as const) {
        const cause = AiError.make({ module: "Test", method: "decide", reason })
        const error = yield* Review.Dismissal.fromReply(numbered, "Evidence").pipe(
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
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(10)), config]), Effect.provide(NodeServices.layer))
  )

  it.effect("skips extraction without eligible findings", () =>
    Effect.gen(function* () {
      const skipped = yield* Review.Dismissal.fromReply(new Map(), "#1 is a false positive.")
      assert.isEmpty(skipped)
    }).pipe(Effect.provide([noExtraction(Money.Usd.make(1)), config]), Effect.provide(NodeServices.layer))
  )

  it.effect("rejects oversized requests before calling the model", () =>
    Effect.gen(function* () {
      const source = yield* findings(1)
      const policy = yield* DecisionPolicy
      const error = yield* Review.Dismissal.fromReply(source, "A short reply.").pipe(
        Effect.provideService(DecisionPolicy, { ...policy, maxRequestTokens: 20 }),
        Effect.flip
      )
      assert.deepInclude(error, {
        _tag: "DismissalExtractionError",
        reason: Review.Dismissal.ExtractionErrorReason.cases.ReplyTooLarge.make({})
      })
    }).pipe(Effect.provide([noExtraction(Money.Usd.make(1)), config]), Effect.provide(NodeServices.layer))
  )

  it.effect("leaves findings unchanged when extraction has no allowance", () =>
    Effect.gen(function* () {
      const source = yield* findings(1)
      const result = yield* Review.Dismissal.fromReply(source, "#1 is a false positive. Encoded value.").pipe(
        Effect.flip
      )
      assert.instanceOf(result, Allowance.AllowanceError)
      assert.strictEqual(result.reason._tag, "Exhausted")
      assert.strictEqual(Runtime.getErrorExitCode(result), 2)
      assert.strictEqual(CliError.getUserMessage(result), "The decision model allowance was exhausted.")
    }).pipe(Effect.provide([noExtraction(), config]), Effect.provide(NodeServices.layer))
  )

  it.effect("checks the target ID on the line selected by the model", () =>
    Effect.gen(function* () {
      const numbered = yield* findings(1)
      let label: "line1" | "none" = "line1"
      const requests: Array<unknown> = []
      const model = yield* DecisionModel.make({
        decide: ({ state }) => {
          requests.push(state)
          const selected = label === "line1"
          return Effect.succeed({
            answers: {
              finding1: {
                _tag: "Classify" as const,
                label,
                probabilities: {
                  line1: selected ? 1 : 0,
                  none: selected ? 0 : 1,
                  ...(Predicate.hasProperty(state, "line2") && { line2: 0 })
                }
              }
            },
            metadata: { cost: 1 },
            usage: { inputTokens: 10, outputTokens: 2 }
          })
        }
      })
      const review = (reply: string) =>
        Review.Dismissal.fromReply(numbered, reply).pipe(Effect.provideService(DecisionModel.DecisionModel, model))
      const reason = "#1 False positive. As with #2 and #3, the instruction to leave open connections is intentional."
      const accepted = yield* review(reason)
      assert.strictEqual(accepted[0]?.dismissal.value.reason, reason)
      const mismatched = yield* review("#2 False positive. Same reason as #1.")
      assert.isEmpty(mismatched)
      label = "none"
      for (const reply of [
        "#1: This one stays open. The literal may be decoder input.",
        `${reason}\n#1 Keep open.`,
        "#1 and #2 are false positives. Both are constants.",
        "#1 False positive. This is a constant. #2 is a false positive too."
      ]) {
        const skipped = yield* review(reply)
        assert.isEmpty(skipped)
      }
      assert.deepInclude(requests, { line1: reason, line2: "#1 Keep open." })
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(10)), config]), Effect.provide(NodeServices.layer))
  )

  it.effect("rejects reused evidence and leaves uncertain findings alone", () =>
    Effect.gen(function* () {
      const numbered = yield* findings(2)
      const answer = (probability: number) => ({
        _tag: "Classify" as const,
        label: "line1",
        probabilities: { line1: probability, none: 1 - probability }
      })
      const review = (probability: number) =>
        Review.Dismissal.fromReply(numbered, "False positive because this is encoded test input.").pipe(
          Effect.provide(
            Layer.effect(
              DecisionModel.DecisionModel,
              DecisionModel.make({
                decide: () =>
                  Effect.succeed({
                    answers: { finding1: answer(1), finding2: answer(probability) },
                    metadata: { cost: 1 },
                    usage: { inputTokens: 10, outputTokens: 2 }
                  })
              })
            )
          )
        )
      const ambiguous = yield* Effect.flip(review(1))
      assert.deepInclude(ambiguous, {
        _tag: "DismissalExtractionError",
        reason: Review.Dismissal.ExtractionErrorReason.cases.AmbiguousEvidence.make({})
      })
      const uncertain = yield* review(0.5)
      assert.lengthOf(uncertain, 1)
      assert.strictEqual(uncertain[0]?.dismissal.file.path, "file.ts")
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(10)), config]), Effect.provide(NodeServices.layer))
  )
})
