import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema as S, String } from "effect"

import { DisputeReason, IncompleteAssessmentReason } from "../Assessment/index.ts"
import { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as Comparison from "../Report/Comparison.ts"
import * as Finding from "../Report/Finding.ts"
import * as Report from "../Report/index.ts"
import * as Review from "../Review/index.ts"
import * as JsonString from "../util/JsonString.ts"

const digest = String.repeat("a", 64)
const example = {
  digest,
  trait: {
    name: "example",
    purpose: "Explain why.",
    assertion: "Check this.",
    body: "Details.",
    prelude: "Read first."
  }
}
const other = { digest, trait: { name: "other", purpose: "Other.", assertion: "Check that." } }
const excluded = { _tag: "Excluded", by: "content" } as const
const location = { start: { line: 2, column: 5 }, end: { line: 3, column: 1 } }

describe("reporting", () => {
  it.effect("compares replacements, disputes and unfinished checks separately", () =>
    Effect.gen(function* () {
      const make = S.decodeEffect(Report.Report)
      const violation = { trait: "example", adherence: 0.1, threshold: 0.5 }
      const before = yield* make({ files: [{ path: "file.ts", violations: [violation] }], guidance: {} })
      const changed = yield* make({
        files: [{ path: "file.ts", violations: [{ ...violation, location }] }],
        guidance: {}
      })
      const unfinished = yield* make({
        files: [{ path: "file.ts", incomplete: [{ trait: "example", reason: { _tag: "BudgetExhausted" } }] }],
        guidance: {}
      })
      const fixed = { reported: 1, fixed: 1, disputed: 0, remaining: 0, new: 0, unverified: 0, incomplete: 0 }
      assert.deepEqual(Comparison.make(before, undefined), fixed)
      assert.deepEqual(Comparison.make(before, changed), { ...fixed, new: 1 })
      assert.deepEqual(Comparison.make(before, before), { ...fixed, fixed: 0, remaining: 1 })
      const partial = Comparison.make(before, unfinished)
      assert.deepEqual(partial, { ...fixed, fixed: 0, unverified: 1, incomplete: 1 })
      assert.strictEqual(
        Comparison.render(partial, "fix"),
        "Fixed: 0. Disputed: 0. Remaining: 0. New: 0. Unverified: 1. Verification incomplete (1 unfinished check)."
      )
      const file = before.files[0]
      const evidence = DisputeReason.make("Encoded input")
      const item = { path: file.path, trait: file.violations![0].trait, reason: evidence }
      const disputed = Comparison.make(before, undefined, [item])
      const rendered = yield* Finding.render(Finding.disputeFor(Finding.findings(changed)[0]!, evidence))
      assert.strictEqual(rendered, "file.ts:2:5-3:1  disputed  example")
      assert.deepEqual(disputed, { ...fixed, fixed: 0, disputed: 1 })
      assert.strictEqual(Comparison.render(disputed, "confirm"), "Reported: 1 · Disputed: 1 · Remaining: 0")
    })
  )

  it.effect("reports nothing for a run of passes and exclusions", () =>
    Effect.gen(function* () {
      const run = yield* S.decodeEffect(Evaluation)({
        evaluator: digest,
        traits: [example, other],
        files: {
          "clean.ts": {
            digest,
            traits: {
              example: {
                _tag: "Assessed",
                assessment: { threshold: 0.5, segments: [{ adherence: 0.9 }, { applicability: 0.1 }] }
              },
              other: excluded
            }
          }
        }
      })
      assert.isUndefined(Report.fromEvaluation(run))
    })
  )

  it.effect("serializes whole-file and localized violations with only the violated traits' guidance", () =>
    Effect.gen(function* () {
      const run = yield* S.decodeEffect(Evaluation)({
        evaluator: digest,
        traits: [example, other],
        files: {
          "clean.ts": { digest, traits: { example: excluded, other: excluded } },
          "example.ts": {
            digest,
            traits: {
              example: {
                _tag: "Assessed",
                assessment: {
                  threshold: 0.5,
                  segments: [{ adherence: 0.2 }, { location: "2:5-3:1", adherence: 0.49 }, { adherence: 0.8 }]
                }
              },
              other: { _tag: "Assessed", assessment: { threshold: 0.5, segments: [{ adherence: 0.7 }] } }
            }
          }
        }
      })
      const report = Report.fromEvaluation(run)
      assert.isDefined(report)
      assert.isFalse(Report.hasIncomplete(report))
      const json = yield* JsonString.encode(Report.Report)(report)
      const serialized = yield* JsonString.decode(S.Unknown)(json)
      assert.deepEqual<unknown>(serialized, {
        files: [
          {
            path: "example.ts",
            violations: [
              { trait: "example", adherence: 0.2, threshold: 0.5 },
              { trait: "example", location, adherence: 0.49, threshold: 0.5 }
            ]
          }
        ],
        guidance: { example: { purpose: "Explain why.", assertion: "Check this.", body: "Details." } }
      })
      const text = yield* Report.render(report)
      assert.strictEqual(text, "example.ts  violation  example\nexample.ts:2:5-3:1  violation  example")
    })
  )

  it.effect("explains incomplete checks to users and agents and keeps the findings made before they stopped", () =>
    Effect.gen(function* () {
      const reason = IncompleteAssessmentReason.cases.BudgetExhausted.make({})
      const run = yield* S.decodeEffect(Evaluation)({
        evaluator: digest,
        traits: [example, other],
        files: {
          "a.ts": { digest, traits: { example: { _tag: "Incomplete", reason }, other: excluded } },
          "b.ts": {
            digest,
            traits: {
              example: {
                _tag: "Incomplete",
                reason,
                partial: { threshold: 0.5, segments: [{ location: "2:5-3:1", adherence: 0.1 }] }
              }
            }
          }
        }
      })
      const report = Report.fromEvaluation(run)
      assert.isDefined(report)
      assert.isTrue(Report.hasIncomplete(report))
      assert.deepEqual<unknown>(report.files, [
        { path: "a.ts", incomplete: [{ trait: "example", reason }] },
        {
          path: "b.ts",
          violations: [{ trait: "example", location, adherence: 0.1, threshold: 0.5 }],
          incomplete: [{ trait: "example", reason }]
        }
      ])
      assert.hasAllKeys(report.guidance, ["example"])
      const text = yield* Report.render(report)
      assert.include(text, "a.ts  incomplete  example — The evaluation budget was exhausted.")
      assert.include(text, "b.ts:2:5-3:1  violation  example")
      const prompt = yield* Review.toPrompt(Report.withFindingIds(report), "fix")
      assert.include(prompt, '"_tag": "BudgetExhausted"')
      assert.notInclude(prompt, "The evaluation budget was exhausted.")
      assert.include(prompt, '"purpose": "Explain why."')
    })
  )
})
