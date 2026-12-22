import { assert, describe, it } from "@effect/vitest"
import { Array, Effect, Exit, pipe, Schema as S, String } from "effect"

import { IncompleteAssessmentReason, SegmentAssessment } from "../Assessment/index.ts"
import { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as Comparison from "../Report/Comparison.ts"
import * as Finding from "../Report/Finding.ts"
import * as FindingIdGenerator from "../Report/FindingIdGenerator.ts"
import * as Report from "../Report/index.ts"
import * as Review from "../Review/index.ts"
import { Threshold, Reason } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as TestScores from "./TestScores.ts"

const digest = String.repeat("a", 64)
const example = {
  file: { path: "traits/example.md", digest },
  content: {
    name: "example",
    purpose: "Explain why.",
    assertion: "Check this.",
    body: "Details.",
    prelude: "Read first."
  }
}
const other = {
  file: { path: "traits/other.md", digest },
  content: { name: "other", purpose: "Other.", assertion: "Check that." }
}
const excluded = { _tag: "Excluded", by: "content" } as const
const location = { start: { line: 2, column: 5 }, end: { line: 3, column: 1 } }

describe("reporting", () => {
  it("allows empty results but requires a finding or unfinished check for a report", () => {
    const results = { findings: [], incomplete: [] }
    assert.isTrue(S.is(Report.ReportResults)(results))
    assert.isFalse(S.is(Report.Report)({ ...results, guidance: {} }))
  })

  it("preserves the score constraint in assessments, findings and inconclusive segments", () => {
    const finding = {
      path: "file.ts",
      trait: "example",
      threshold: Threshold.defaultThreshold,
      verdict: { _tag: "NotApplicable" }
    }
    const segment = { path: "file.ts", reason: "applicability" }
    for (const [scores, valid] of [
      [TestScores.make(0), true],
      [{ ...TestScores.make(0), adherence: 0.5 }, false],
      [{ ...TestScores.make(0), applicability: 0.5 }, false],
      [TestScores.make(0.5, 0), true]
    ] as const) {
      assert.strictEqual(S.is(SegmentAssessment)({ scores }), valid)
      assert.strictEqual(S.is(Report.Finding)({ ...finding, scores }), valid)
      assert.strictEqual(S.is(Report.InconclusiveSegment)({ ...segment, scores }), valid)
    }
    assert.isFalse(S.is(Report.InconclusiveSegment)({ ...segment, reason: "adherence", scores: TestScores.make(0) }))
  })

  it("requires explicit cutoffs when decoding violations and inconclusive groups", () => {
    const violation = { id: 1, dismissible: true, trait: "example", adherence: 0.1 }
    const group = {
      segments: [{ path: "file.ts", reason: "adherence", scores: TestScores.make(1, 0.5) }]
    }
    const decodeViolation = S.decodeUnknownExit(Report.Violation)
    const decodeGroup = S.decodeUnknownExit(Report.Inconclusive)
    assert.isTrue(Exit.isSuccess(decodeViolation({ ...violation, threshold: Threshold.defaultThreshold })))
    assert.isTrue(Exit.isFailure(decodeViolation(violation)))
    assert.isTrue(Exit.isSuccess(decodeGroup({ ...group, range: Threshold.defaultThreshold })))
    assert.isTrue(Exit.isFailure(decodeGroup(group)))
    assert.isTrue(Exit.isFailure(decodeGroup({ ...group, range: Threshold.defaultThreshold, subject: " " })))
    assert.isTrue(Exit.isFailure(decodeGroup({ ...group, range: Threshold.defaultThreshold, assertion: "" })))
  })

  it.effect("keeps guidance and dismissal targets separate for same-named traits", () =>
    Effect.gen(function* () {
      const traits = [other, { ...example, content: { ...other.content, purpose: "Another rule." } }]
      const assessed = { _tag: "Assessed", assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] } } as const
      const run = yield* S.decodeEffect(Evaluation)({
        model: "openai/example",
        threshold: Threshold.defaultThreshold,
        traits,
        files: { "file.ts": { digest, traits: { "traits/example.md": assessed, "traits/other.md": assessed } } }
      })
      const report = yield* Report.make(run).pipe(Effect.provide(FindingIdGenerator.layer))
      assert.isDefined(report)
      const review = Report.forReview(report)
      assert.strictEqual(review.guidance["traits/other.md"]?.purpose, "Other.")
      assert.strictEqual(review.guidance["traits/example.md"]?.purpose, "Another rule.")
      const indexed = Report.indexFindings({ report, evaluation: run })
      assert.deepEqual(
        Array.map(Array.fromIterable(indexed.values()), ({ trait }) => trait.path),
        ["traits/other.md", "traits/example.md"]
      )
    })
  )

  it.effect("keeps every verdict while limiting review to open violations", () =>
    Effect.gen(function* () {
      const run = yield* S.decodeEffect(Evaluation)({
        model: "openai/example",
        threshold: Threshold.defaultThreshold,
        traits: [example, other],
        files: {
          "file.ts": {
            digest,
            traits: {
              "traits/example.md": {
                _tag: "Assessed",
                assessment: { segments: [{ scores: TestScores.make(1, 0.5) }] }
              },
              "traits/other.md": {
                _tag: "Assessed",
                assessment: {
                  segments: [
                    { location: "1:1-2:1", scores: TestScores.make(1, 0.1) },
                    { location: "2:1-3:1", scores: TestScores.make(1, 0.1), dismissed: "Fixture" },
                    { location: "3:1-4:1", scores: TestScores.make(1, 0.9) }
                  ]
                }
              }
            }
          }
        }
      })
      const report = yield* Report.make(run).pipe(Effect.provide(FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.isFalse(S.is(Report.Report)({ ...report, findings: undefined }))
      assert.deepEqual(
        Array.map(report.findings, ({ verdict }) => verdict._tag),
        ["Inconclusive", "Violation", "Dismissed", "Compliant"]
      )
      assert.deepEqual(Report.counts(report), { violations: 1, files: 1, incomplete: 0 })
      assert.deepEqual<unknown>(Report.inconclusive(report), {
        "traits/example.md": {
          range: Threshold.defaultThreshold,
          assertion: "Check this.",
          segments: [{ path: "file.ts", scores: TestScores.make(1, 0.5), reason: "adherence" }]
        }
      })
      const review = Report.forReview(report)
      assert.deepEqual<unknown>(review.guidance, { "traits/other.md": { purpose: "Other.", assertion: "Check that." } })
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
        scores: TestScores.make(1, 0.1),
        threshold: Threshold.defaultThreshold,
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
      assert.deepEqual(Comparison.make({ before, after: undefined }), fixed)
      assert.deepEqual(Comparison.make({ before, after: changed }), { ...fixed, new: 1 })
      assert.deepEqual(Comparison.make({ before, after: before }), { ...fixed, fixed: 0, remaining: 1 })
      const partial = Comparison.make({ before, after: unfinished })
      assert.deepEqual(partial, { ...fixed, fixed: 0, unverified: 1, incomplete: 1 })
      assert.strictEqual(
        Comparison.render(partial, "fix"),
        "Fixed: 0. Dismissed: 0. Remaining: 0. New: 0. Unverified: 1. Verification incomplete (1 unfinished check)."
      )
      const evidence = Reason.make("Encoded input")
      const after = yield* make({
        incomplete: [],
        guidance: {},
        findings: [
          {
            path: violation.path,
            trait: violation.trait,
            scores: TestScores.make(1, 0.1),
            threshold: Threshold.defaultThreshold,
            verdict: { _tag: "Dismissed", reason: evidence }
          }
        ]
      })
      const dismissed = Comparison.make({ before, after })
      assert.strictEqual(Comparison.make({ before: after, after }).dismissed, 0)
      const text = yield* Report.render(after)
      assert.strictEqual(text, "file.ts  dismissed  example")
      assert.isFalse(Report.needsAttention(after))
      const localized = yield* make({ ...after, findings: [{ ...after.findings[0]!, location }] })
      const rendered = yield* Report.render(localized)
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
          threshold: Threshold.defaultThreshold,
          traits: [{ ...example, content: { ...example.content, subject: "Callbacks" } }],
          files: {
            "first.ts": {
              digest,
              traits: {
                "traits/example.md": {
                  _tag: "Assessed",
                  assessment: {
                    segments: [
                      { location: "1:1-2:1", scores: TestScores.make(0.46, 0.1) },
                      { location: "2:5-3:1", scores: TestScores.make(0.49, 0.2) },
                      { location: "3:1-4:1", scores: TestScores.make(0.53, 0.3) }
                    ]
                  }
                }
              }
            },
            "second.ts": {
              digest,
              traits: {
                "traits/example.md": {
                  _tag: "Assessed",
                  assessment: { segments: [{ scores: TestScores.make(0.95, 0.45) }] }
                }
              }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.deepEqual(report.findings[3]?.verdict, Report.Verdict.cases.Inconclusive.make({ reason: "adherence" }))
      assert.deepEqual(Report.forReview(report), { files: [], guidance: {} })
      assert.deepEqual<unknown>(Report.inconclusive(report), {
        "traits/example.md": {
          subject: "Callbacks",
          assertion: "Check this.",
          range: [0.45, 0.55],
          segments: [
            {
              path: "first.ts",
              reason: "applicability",
              location: { start: { line: 1, column: 1 }, end: { line: 2, column: 1 } },
              scores: TestScores.make(0.46, 0.1)
            },
            { path: "first.ts", reason: "applicability", location, scores: TestScores.make(0.49, 0.2) },
            {
              path: "first.ts",
              reason: "applicability",
              location: { start: { line: 3, column: 1 }, end: { line: 4, column: 1 } },
              scores: TestScores.make(0.53, 0.3)
            },
            { path: "second.ts", reason: "adherence", scores: TestScores.make(0.95, 0.45) }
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
          threshold: Threshold.defaultThreshold,
          traits: [{ ...example, content: { ...example.content, subject: "Callbacks" } }, other],
          files: {
            "clean.ts": {
              digest,
              traits: {
                "traits/example.md": {
                  _tag: "Assessed",
                  assessment: {
                    segments: [{ scores: TestScores.make(1, 0.9) }, { scores: TestScores.make(0.1, 0.1) }]
                  }
                },
                "traits/other.md": excluded
              }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(FindingIdGenerator.layer))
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
          threshold: Threshold.defaultThreshold,
          traits: [{ ...example, content: { ...example.content, subject: "Callbacks" } }, other],
          files: {
            "clean.ts": { digest, traits: { "traits/example.md": excluded, "traits/other.md": excluded } },
            "example.ts": {
              digest,
              traits: {
                "traits/example.md": {
                  _tag: "Assessed",
                  assessment: {
                    segments: [
                      { scores: TestScores.make(1, 0.2) },
                      { scores: TestScores.make(1, 0.8) },
                      { location: "2:5-3:1", scores: TestScores.make(1, 0.44) }
                    ]
                  }
                },
                "traits/other.md": {
                  _tag: "Assessed",
                  assessment: { segments: [{ scores: TestScores.make(1, 0.7) }] }
                }
              }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.isFalse(Report.hasIncomplete(report))
      const repeat = yield* Report.make(run).pipe(Effect.provide(FindingIdGenerator.layer))
      assert.deepEqual(
        Array.map(Report.violations(repeat), ({ violation }) => violation.id),
        [1, 2]
      )
      const summary = Report.forReview(report)
      assert.deepEqual(
        report.findings[0]?.verdict,
        Report.Verdict.cases.Violation.make({ id: Report.FindingId.make(1), dismissible: false })
      )
      const json = yield* pipe(summary, JsonString.encode(Report.ReviewInput))
      const serialized = yield* pipe(json, JsonString.decode(S.Unknown))
      assert.deepEqual<unknown>(serialized, {
        files: [
          {
            path: "example.ts",
            violations: [
              {
                id: 1,
                dismissible: false,
                trait: "traits/example.md",
                adherence: 0.2,
                threshold: Threshold.defaultThreshold
              },
              {
                id: 2,
                dismissible: false,
                trait: "traits/example.md",
                location,
                adherence: 0.44,
                threshold: Threshold.defaultThreshold
              }
            ]
          }
        ],
        guidance: {
          "traits/example.md": {
            subject: "Callbacks",
            purpose: "Explain why.",
            assertion: "Check this.",
            body: "Details."
          }
        }
      })
      const text = yield* Report.render(report)
      assert.strictEqual(
        text,
        "example.ts  violation  traits/example.md\nexample.ts:2:5-3:1  violation  traits/example.md"
      )
    })
  )

  it.effect("does not treat model timeouts as unfunded checks", () =>
    Effect.gen(function* () {
      const report = yield* S.decodeEffect(Report.Report)({
        findings: [],
        incomplete: [{ path: "a.ts", trait: "traits/example.md", reason: { _tag: "ModelTimeout" } }],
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
          threshold: Threshold.defaultThreshold,
          traits: [example, other],
          files: {
            "a.ts": {
              digest,
              traits: { "traits/example.md": { _tag: "Incomplete", reason }, "traits/other.md": excluded }
            },
            "b.ts": {
              digest,
              traits: {
                "traits/example.md": {
                  _tag: "Incomplete",
                  reason,
                  partial: { segments: [{ location: "2:5-3:1", scores: TestScores.make(1, 0.1) }] }
                }
              }
            }
          }
        },
        S.decodeEffect(Evaluation)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.isTrue(Report.hasIncomplete(report))
      assert.isTrue(Report.hasUnfundedChecks(report))
      assert.deepEqual<unknown>(Report.forReview(report).files, [
        { path: "a.ts", incomplete: [{ trait: "traits/example.md", reason }] },
        {
          path: "b.ts",
          violations: [
            {
              id: 1,
              dismissible: false,
              trait: "traits/example.md",
              location,
              adherence: 0.1,
              threshold: Threshold.defaultThreshold
            }
          ],
          incomplete: [{ trait: "traits/example.md", reason }]
        }
      ])
      assert.hasAllKeys(report.guidance, ["traits/example.md"])
      const text = yield* Report.render(report)
      assert.include(text, "a.ts  incomplete  traits/example.md — The decision model allowance was exhausted.")
      assert.include(text, "b.ts:2:5-3:1  violation  traits/example.md")
      const prompt = yield* Review.toPrompt(report, "fix")
      assert.include(prompt, '"id": 1')
      assert.include(prompt, '"dismissible": false')
      assert.include(prompt, '"_tag": "AllowanceExhausted"')
      assert.notInclude(prompt, "The decision model allowance was exhausted.")
      assert.include(prompt, '"purpose": "Explain why."')
    })
  )
})
