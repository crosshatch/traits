import { assert, describe, it } from "@effect/vitest"
import { Array, Effect, Exit, pipe, Schema as S, String } from "effect"

import { DismissalReason, IncompleteAssessmentReason } from "../Assessment/index.ts"
import { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as Comparison from "../Report/Comparison.ts"
import * as Finding from "../Report/Finding.ts"
import * as Report from "../Report/index.ts"
import * as Review from "../Review/index.ts"
import { defaultThreshold as threshold } from "../schema/Threshold.ts"
import * as JsonString from "../util/JsonString.ts"

const digest = String.repeat("a", 64)
const example = {
  file: { path: "traits/example.md", digest },
  trait: {
    name: "example",
    purpose: "Explain why.",
    assertion: "Check this.",
    body: "Details.",
    prelude: "Read first."
  }
}
const other = {
  file: { path: "traits/other.md", digest },
  trait: { name: "other", purpose: "Other.", assertion: "Check that." }
}
const excluded = { _tag: "Excluded", by: "content" } as const
const location = { start: { line: 2, column: 5 }, end: { line: 3, column: 1 } }

describe("reporting", () => {
  it("requires explicit cutoffs when decoding violations and inconclusive groups", () => {
    const violation = { id: 1, dismissible: true, trait: "example", adherence: 0.1 }
    const group = {
      segments: [{ path: "file.ts", reason: "adherence", applicability: 1, adherence: 0.5 }]
    }
    const decodeViolation = S.decodeUnknownExit(Report.Violation)
    const decodeGroup = S.decodeUnknownExit(Report.Inconclusive)
    assert.isTrue(Exit.isSuccess(decodeViolation({ ...violation, threshold })))
    assert.isTrue(Exit.isFailure(decodeViolation(violation)))
    assert.isTrue(Exit.isSuccess(decodeGroup({ ...group, range: threshold })))
    assert.isTrue(Exit.isFailure(decodeGroup(group)))
  })

  it.effect("keeps every verdict while limiting review to open violations", () =>
    Effect.gen(function* () {
      const run = yield* S.decodeEffect(Evaluation)({
        model: "openai/example",
        threshold,
        traits: [example, other],
        files: {
          "file.ts": {
            digest,
            traits: {
              example: { _tag: "Assessed", assessment: { segments: [{ applicability: 1, adherence: 0.5 }] } },
              other: {
                _tag: "Assessed",
                assessment: {
                  segments: [
                    { location: "1:1-2:1", applicability: 1, adherence: 0.1 },
                    { location: "2:1-3:1", applicability: 1, adherence: 0.1, dismissed: "Fixture" },
                    { location: "3:1-4:1", applicability: 1, adherence: 0.9 }
                  ]
                }
              }
            }
          }
        }
      })
      const report = yield* Report.standalone(run)
      assert.isDefined(report)
      assert.isFalse(S.is(Report.Report)({ ...report, findings: undefined }))
      assert.deepEqual(
        Array.map(report.findings, ({ verdict }) => verdict._tag),
        ["Inconclusive", "Violation", "Dismissed", "Compliant"]
      )
      assert.deepEqual(Report.counts(report), { violations: 1, files: 1, incomplete: 0 })
      assert.deepEqual<unknown>(Report.inconclusive(report), {
        example: {
          range: threshold,
          assertion: "Check this.",
          segments: [{ path: "file.ts", applicability: 1, adherence: 0.5, reason: "adherence" }]
        }
      })
      const review = Report.forReview(report)
      assert.deepEqual<unknown>(review.guidance, { other: { purpose: "Other.", assertion: "Check that." } })
      assert.lengthOf(review.files, 1)
      assert.deepEqual(
        Array.map(review.files[0]?.violations ?? [], ({ id }) => id),
        [1]
      )
      const prompt = yield* Review.toPrompt(report, "fix")
      assert.notInclude(prompt, "Fixture")
      assert.notInclude(prompt, "Check this.")
    })
  )

  it.effect("compares replacements, dismissals and unfinished checks separately", () =>
    Effect.gen(function* () {
      const make = S.decodeEffect(Report.Report)
      const violation = {
        path: "file.ts",
        trait: "example",
        applicability: 1,
        adherence: 0.1,
        threshold,
        verdict: { _tag: "Violation", id: 1, dismissible: true }
      } as const
      const before = yield* make({ findings: [violation], incomplete: [], guidance: {} })
      const changed = yield* make({
        findings: [{ ...violation, location }],
        incomplete: [],
        guidance: {}
      })
      const unfinished = yield* make({
        findings: [],
        incomplete: [{ path: "file.ts", trait: "example", reason: { _tag: "AllowanceExhausted" } }],
        guidance: {}
      })
      const fixed = { reported: 1, fixed: 1, dismissed: 0, remaining: 0, new: 0, unverified: 0, incomplete: 0 }
      assert.deepEqual(Comparison.make(before, undefined), fixed)
      assert.deepEqual(Comparison.make(before, changed), { ...fixed, new: 1 })
      assert.deepEqual(Comparison.make(before, before), { ...fixed, fixed: 0, remaining: 1 })
      const partial = Comparison.make(before, unfinished)
      assert.deepEqual(partial, { ...fixed, fixed: 0, unverified: 1, incomplete: 1 })
      assert.strictEqual(
        Comparison.render(partial, "fix"),
        "Fixed: 0. Dismissed: 0. Remaining: 0. New: 0. Unverified: 1. Verification incomplete (1 unfinished check)."
      )
      const evidence = DismissalReason.make("Encoded input")
      const after = yield* make({
        incomplete: [],
        guidance: {},
        findings: [
          {
            path: violation.path,
            trait: violation.trait,
            applicability: 1,
            adherence: 0.1,
            threshold,
            verdict: { _tag: "Dismissed", reason: evidence }
          }
        ]
      })
      const dismissed = Comparison.make(before, after)
      assert.strictEqual(Comparison.make(after, after).dismissed, 0)
      const text = yield* Report.render(after)
      assert.strictEqual(text, "file.ts  dismissed  example")
      assert.isFalse(Report.needsAttention(after))
      const { path, violation: localized } = Finding.violations(changed)[0]!
      assert.isDefined(localized.location)
      const rendered = yield* Finding.render(path, {
        path,
        trait: localized.trait,
        location: localized.location,
        reason: evidence
      })
      assert.strictEqual(rendered, "file.ts:2:5-3:1  dismissed  example")
      assert.deepEqual(dismissed, { ...fixed, fixed: 0, dismissed: 1 })
      assert.strictEqual(Comparison.render(dismissed, "confirm"), "Reported: 1 · Dismissed: 1 · Remaining: 0")
    })
  )

  it.effect("reports every inconclusive segment in evaluation order across files", () =>
    Effect.gen(function* () {
      const run = yield* pipe(
        {
          model: "openai/example",
          threshold,
          traits: [{ ...example, trait: { ...example.trait, subject: "Callbacks" } }],
          files: {
            "first.ts": {
              digest,
              traits: {
                example: {
                  _tag: "Assessed",
                  assessment: {
                    segments: [
                      { location: "1:1-2:1", applicability: 0.46, adherence: 0.1 },
                      { location: "2:5-3:1", applicability: 0.49, adherence: 0.2 },
                      { location: "3:1-4:1", applicability: 0.53, adherence: 0.3 }
                    ]
                  }
                }
              }
            },
            "second.ts": {
              digest,
              traits: {
                example: {
                  _tag: "Assessed",
                  assessment: { segments: [{ applicability: 0.95, adherence: 0.45 }] }
                }
              }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const report = yield* Report.standalone(run)
      assert.isDefined(report)
      assert.deepEqual<unknown>(report.findings[3]?.verdict, { _tag: "Inconclusive", reason: "adherence" })
      assert.deepEqual(Report.forReview(report), { files: [], guidance: {} })
      assert.deepEqual<unknown>(Report.inconclusive(report), {
        example: {
          subject: "Callbacks",
          assertion: "Check this.",
          range: [0.45, 0.55],
          segments: [
            {
              path: "first.ts",
              reason: "applicability",
              location: { start: { line: 1, column: 1 }, end: { line: 2, column: 1 } },
              applicability: 0.46,
              adherence: 0.1
            },
            { path: "first.ts", reason: "applicability", location, applicability: 0.49, adherence: 0.2 },
            {
              path: "first.ts",
              reason: "applicability",
              location: { start: { line: 3, column: 1 }, end: { line: 4, column: 1 } },
              applicability: 0.53,
              adherence: 0.3
            },
            { path: "second.ts", reason: "adherence", applicability: 0.95, adherence: 0.45 }
          ]
        }
      })
      assert.isTrue(S.is(Report.Report)(report))
      assert.isFalse(Report.hasIncomplete(report))
      assert.isFalse(Report.hasViolations(report))
      assert.isEmpty(Finding.violations(report))
      const rendered = yield* Report.render(report)
      assert.include(rendered, "4 segments")
      assert.include(rendered, "first.ts:3:1-4:1")
      assert.include(rendered, "Subject: Callbacks")
      assert.include(rendered, "Assertion: Check this.")
      assert.include(rendered, "second.ts  review assertion")
      assert.include(rendered, "first.ts:2:5-3:1  review subject")
    })
  )

  it.effect("retains passing scores while omitting exclusions and requiring no action", () =>
    Effect.gen(function* () {
      const run = yield* pipe(
        {
          model: "openai/example",
          threshold,
          traits: [example, other],
          files: {
            "clean.ts": {
              digest,
              traits: {
                example: {
                  _tag: "Assessed",
                  assessment: {
                    segments: [
                      { applicability: 1, adherence: 0.9 },
                      { applicability: 0.1, adherence: 0.1 }
                    ]
                  }
                },
                other: excluded
              }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const report = yield* Report.standalone(run)
      assert.isDefined(report)
      assert.deepEqual(
        Array.map(report.findings, ({ verdict }) => verdict._tag),
        ["Compliant", "NotApplicable"]
      )
      assert.isFalse(Report.needsAttention(report))
    })
  )

  it.effect("serializes whole-file and localized violations with only the violated traits' guidance", () =>
    Effect.gen(function* () {
      const run = yield* pipe(
        {
          model: "openai/example",
          threshold,
          traits: [example, other],
          files: {
            "clean.ts": { digest, traits: { example: excluded, other: excluded } },
            "example.ts": {
              digest,
              traits: {
                example: {
                  _tag: "Assessed",
                  assessment: {
                    segments: [
                      { applicability: 1, adherence: 0.2 },
                      { location: "2:5-3:1", applicability: 1, adherence: 0.44 },
                      { applicability: 1, adherence: 0.8 }
                    ]
                  }
                },
                other: { _tag: "Assessed", assessment: { segments: [{ applicability: 1, adherence: 0.7 }] } }
              }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const report = yield* Report.standalone(run)
      assert.isDefined(report)
      assert.isFalse(Report.hasIncomplete(report))
      const repeat = yield* Report.standalone(run)
      assert.deepEqual(
        Array.map(Report.violations(repeat), ({ violation }) => violation.id),
        [1, 2]
      )
      const summary = Report.forReview(report)
      assert.deepEqual<unknown>(report.findings[0]?.verdict, { _tag: "Violation", id: 1, dismissible: false })
      const json = yield* pipe(summary, JsonString.encode(Report.ReviewInput))
      const serialized = yield* pipe(json, JsonString.decode(S.Unknown))
      assert.deepEqual<unknown>(serialized, {
        files: [
          {
            path: "example.ts",
            violations: [
              { id: 1, dismissible: false, trait: "example", adherence: 0.2, threshold },
              { id: 2, dismissible: false, trait: "example", location, adherence: 0.44, threshold }
            ]
          }
        ],
        guidance: { example: { purpose: "Explain why.", assertion: "Check this.", body: "Details." } }
      })
      const text = yield* Report.render(report)
      assert.strictEqual(text, "example.ts  violation  example\nexample.ts:2:5-3:1  violation  example")
    })
  )

  it.effect("does not treat model timeouts as unfunded checks", () =>
    Effect.gen(function* () {
      const report = yield* S.decodeEffect(Report.Report)({
        findings: [],
        incomplete: [{ path: "a.ts", trait: "example", reason: { _tag: "ModelTimeout" } }],
        guidance: {}
      })
      assert.isFalse(Report.hasUnfundedChecks(report))
    })
  )

  it.effect("explains incomplete checks to users and agents and keeps the findings made before they stopped", () =>
    Effect.gen(function* () {
      const reason = IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
      const run = yield* pipe(
        {
          model: "openai/example",
          threshold,
          traits: [example, other],
          files: {
            "a.ts": { digest, traits: { example: { _tag: "Incomplete", reason }, other: excluded } },
            "b.ts": {
              digest,
              traits: {
                example: {
                  _tag: "Incomplete",
                  reason,
                  partial: { segments: [{ location: "2:5-3:1", applicability: 1, adherence: 0.1 }] }
                }
              }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const report = yield* Report.standalone(run)
      assert.isDefined(report)
      assert.isTrue(Report.hasIncomplete(report))
      assert.isTrue(Report.hasUnfundedChecks(report))
      assert.deepEqual<unknown>(Report.forReview(report).files, [
        { path: "a.ts", incomplete: [{ trait: "example", reason }] },
        {
          path: "b.ts",
          violations: [{ id: 1, dismissible: false, trait: "example", location, adherence: 0.1, threshold }],
          incomplete: [{ trait: "example", reason }]
        }
      ])
      assert.hasAllKeys(report.guidance, ["example"])
      const text = yield* Report.render(report)
      assert.include(text, "a.ts  incomplete  example — The decision model allowance was exhausted.")
      assert.include(text, "b.ts:2:5-3:1  violation  example")
      const prompt = yield* Review.toPrompt(report, "fix")
      assert.include(prompt, '"id": 1')
      assert.include(prompt, '"dismissible": false')
      assert.include(prompt, '"_tag": "AllowanceExhausted"')
      assert.notInclude(prompt, "The decision model allowance was exhausted.")
      assert.include(prompt, '"purpose": "Explain why."')
    })
  )
})
