import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema as S, String } from "effect"

import { Evaluation, IncompleteReason } from "../Evaluation/index.ts"
import * as Report from "../Report/index.ts"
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
  it.effect("reports nothing for a run of passes and exclusions", () =>
    Effect.gen(function* () {
      const run = yield* S.decodeEffect(Evaluation)({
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
                  segments: [{ adherence: 0.2 }, { location, adherence: 0.49 }, { adherence: 0.8 }]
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
      assert.strictEqual(
        Report.render(report),
        "example.ts  violation  example\nexample.ts:2:5-3:1  violation  example"
      )
    })
  )

  it.effect("explains incomplete checks to users and agents and keeps the findings made before they stopped", () =>
    Effect.gen(function* () {
      const reason = IncompleteReason.cases.BudgetExhausted.make({})
      const run = yield* S.decodeEffect(Evaluation)({
        traits: [example, other],
        files: {
          "a.ts": { digest, traits: { example: { _tag: "Incomplete", reason }, other: excluded } },
          "b.ts": {
            digest,
            traits: {
              example: {
                _tag: "Incomplete",
                reason,
                partial: { threshold: 0.5, segments: [{ location, adherence: 0.1 }] }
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
      const text = Report.render(report)
      assert.include(text, "a.ts  incomplete  example — The evaluation budget was exhausted.")
      assert.include(text, "b.ts:2:5-3:1  violation  example")
      const prompt = yield* Report.toPrompt(report)
      assert.include(prompt, '"_tag": "BudgetExhausted"')
      assert.notInclude(prompt, "The evaluation budget was exhausted.")
      assert.include(prompt, '"purpose": "Explain why."')
    })
  )
})
