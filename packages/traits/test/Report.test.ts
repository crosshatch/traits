import { assert, describe, it } from "@effect/vitest"
import { Array, Effect, Exit, pipe, Schema as S, String } from "effect"

import { IncompleteAssessmentReason, SegmentAssessment, type SegmentScores } from "../Assessment/index.ts"
import * as Check from "../Check/index.ts"
import * as Report from "../Report/index.ts"
import * as Review from "../Review/index.ts"
import { Threshold, Reason } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as TestScores from "./TestScores.ts"

const digest = String.repeat("a", 64)
const example = {
  pin: { path: "traits/example.md", digest },
  content: {
    name: "example",
    purpose: "Explain why.",
    assertion: "Check this.",
    body: "Details.",
    prelude: "Read first."
  }
}
const other = {
  pin: { path: "traits/other.md", digest },
  content: { name: "other", purpose: "Other.", assertion: "Check that." }
}
const excluded = { _tag: "Excluded", by: "content" } as const
const location = { start: { line: 2, column: 5 }, end: { line: 3, column: 1 } }

describe("reporting", () => {
  it("allows empty results but requires a finding or unfinished check for a report", () => {
    const results = { findings: [], incomplete: [] }
    assert.isTrue(pipe(results, S.is(Report.ReportResults)))
    assert.isFalse(pipe({ ...results, guidance: {} }, S.is(Report.Report)))
  })

  it("requires positive applicability and a conformance score for suspicions", () => {
    const valid = S.is(Report.Finding.Finding)
    const suspicion = (scores: typeof SegmentScores.Encoded) => ({
      path: "file.ts",
      trait: "example",
      threshold: Threshold.standard,
      scores,
      verdict: { _tag: "Suspicion", metadata: { id: 1, dismissible: true } }
    })
    assert.isTrue(valid(suspicion(TestScores.make(1, 0))))
    assert.isFalse(valid(suspicion(TestScores.make(0))))
    assert.isFalse(valid(suspicion({ ...TestScores.make(0), conformance: 0 })))
  })

  it("preserves the score constraint in assessments, findings and uncertain segments", () => {
    const finding = { path: "file.ts", trait: "example", threshold: Threshold.standard }
    const segment = { path: "file.ts", reason: "applicability" }
    for (const [scores, valid] of [
      [TestScores.make(0), true],
      [{ ...TestScores.make(0), conformance: 0.5 }, false],
      [{ ...TestScores.make(0), applicability: 0.5 }, false],
      [TestScores.make(0.5, 0), true]
    ] as const) {
      assert.strictEqual(pipe({ scores }, S.is(SegmentAssessment)), valid)
      assert.strictEqual(
        pipe({ ...finding, scores, verdict: { _tag: "NotApplicable" } }, S.is(Report.Finding.Finding)),
        valid
      )
      assert.strictEqual(pipe({ ...segment, scores }, S.is(Report.UncertainSegment)), valid)
    }
    assert.isFalse(
      pipe({ ...segment, reason: "conformance", scores: TestScores.make(0) }, S.is(Report.UncertainSegment))
    )
  })

  it("requires explicit cutoffs when decoding suspicions and uncertain groups", () => {
    const suspicion = { metadata: { id: 1, dismissible: true }, trait: "example", conformance: 0.1 }
    const group = {
      segments: [{ path: "file.ts", reason: "conformance", scores: TestScores.make(1, 0.5) }]
    }
    const decodeSuspicion = S.decodeUnknownExit(Report.Suspicion)
    const decodeGroup = S.decodeUnknownExit(Report.Uncertain.Uncertain)
    assert.isTrue(Exit.isSuccess(decodeSuspicion({ ...suspicion, threshold: Threshold.standard })))
    assert.isTrue(Exit.isFailure(decodeSuspicion(suspicion)))
    assert.isTrue(Exit.isSuccess(decodeGroup({ ...group, range: Threshold.standard })))
    assert.isTrue(Exit.isFailure(decodeGroup(group)))
    assert.isTrue(Exit.isFailure(decodeGroup({ ...group, range: Threshold.standard, subject: " " })))
    assert.isTrue(Exit.isFailure(decodeGroup({ ...group, range: Threshold.standard, assertion: "" })))
  })

  it.effect("keeps guidance and dismissal targets separate for same-named traits", () =>
    Effect.gen(function* () {
      const traits = [other, { ...example, content: { ...other.content, purpose: "Another trait." } }]
      const assessed = { _tag: "Assessed", assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] } } as const
      const run = yield* pipe(
        {
          context: { model: "openai/example", threshold: Threshold.standard, traits },
          files: {
            "file.ts": {
              read: { _tag: "Read", digest },
              traits: { "traits/example.md": assessed, "traits/other.md": assessed }
            }
          }
        },
        S.decodeEffect(Check.CheckResult)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      const review = Report.ReviewInput.fromReport(report)
      assert.strictEqual(review.guidance["traits/other.md"]?.purpose, "Other.")
      assert.strictEqual(review.guidance["traits/example.md"]?.purpose, "Another trait.")
      const indexed = Report.indexFindings({ report, checkResult: run })
      assert.deepEqual(
        Array.map(Array.fromIterable(indexed.values()), (entry) => entry.trait.path),
        ["traits/other.md", "traits/example.md"]
      )
    })
  )

  it.effect("keeps every verdict while limiting review to open suspicions", () =>
    Effect.gen(function* () {
      const run = yield* pipe(
        {
          context: {
            model: "openai/example",
            threshold: Threshold.standard,
            traits: [example, other]
          },
          files: {
            "file.ts": {
              read: { _tag: "Read", digest },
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
        },
        S.decodeEffect(Check.CheckResult)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.isFalse(pipe({ ...report, findings: undefined }, S.is(Report.Report)))
      assert.deepEqual(
        Array.map(report.findings, (finding) => finding.verdict._tag),
        ["Uncertain", "Suspicion", "Dismissed", "Conforming"]
      )
      assert.deepEqual(Report.counts(report), { suspicions: 1, files: 1, incomplete: 0 })
      assert.deepEqual<unknown>(Report.Uncertain.fromReport(report), {
        "traits/example.md": {
          range: Threshold.standard,
          assertion: "Check this.",
          segments: [{ path: "file.ts", scores: TestScores.make(1, 0.5), reason: "conformance" }]
        }
      })
      const review = Report.ReviewInput.fromReport(report)
      assert.deepEqual<unknown>(review.guidance, { "traits/other.md": { purpose: "Other.", assertion: "Check that." } })
      assert.lengthOf(review.files, 1)
      assert.deepEqual(
        Array.map(review.files[0]?.suspicions ?? [], (suspicion) => suspicion.metadata.id),
        [1]
      )
      const prompt = yield* Review.toPrompt(report, "fix")
      assert.notInclude(prompt, "Fixture")
      assert.notInclude(prompt, "Check this.")
    })
  )

  it.effect("reports contradicting traits with their guidance whether or not anything is suspicious", () =>
    Effect.gen(function* () {
      const contradicting = { _tag: "Contradicting" } as const
      const contradiction = {
        first: "traits/example.md",
        second: "traits/other.md",
        relation: "contradiction",
        probability: 0.9
      } as const
      const decode = (third: typeof Check.TraitResult.Encoded) =>
        pipe(
          {
            context: {
              model: "openai/example",
              threshold: Threshold.standard,
              traits: [example, other, { pin: { path: "traits/third.md", digest }, content: other.content }]
            },
            files: {
              "file.ts": {
                read: { _tag: "Read", digest },
                traits: {
                  "traits/example.md": contradicting,
                  "traits/other.md": contradicting,
                  "traits/third.md": third
                }
              }
            },
            contradictions: [contradiction]
          },
          S.decodeEffect(Check.CheckResult),
          Effect.flatMap(Report.make),
          Effect.provide(Report.FindingIdGenerator.layer)
        )
      const guidance = {
        "traits/example.md": { purpose: "Explain why.", assertion: "Check this.", body: "Details." },
        "traits/other.md": { purpose: "Other.", assertion: "Check that." }
      }
      const passing = yield* decode({
        _tag: "Assessed",
        assessment: { segments: [{ scores: TestScores.make(1, 0.9) }] }
      })
      assert.isDefined(passing)
      assert.deepEqual<unknown>(passing.contradictions, [contradiction])
      assert.isFalse(Report.hasSuspicions(passing))
      assert.isTrue(Report.needsAttention(passing))
      assert.deepEqual<unknown>(Report.ReviewInput.fromReport(passing), { files: [], guidance })
      const suspicious = yield* decode({
        _tag: "Assessed",
        assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
      })
      assert.isDefined(suspicious)
      const review = Report.ReviewInput.fromReport(suspicious)
      assert.deepEqual(
        Array.map(review.files[0]?.suspicions ?? [], (suspicion) => suspicion.trait),
        ["traits/third.md"]
      )
      assert.hasAllKeys(review.guidance, ["traits/example.md", "traits/other.md", "traits/third.md"])
    })
  )

  it.effect("compares replacements, dismissals and unfinished checks separately", () =>
    Effect.gen(function* () {
      const make = S.decodeEffect(Report.Report)
      const suspicion = {
        path: "file.ts",
        trait: "example",
        threshold: Threshold.standard,
        scores: TestScores.make(1, 0.1),
        verdict: { _tag: "Suspicion", metadata: { id: 1, dismissible: true } }
      } as const
      const before = yield* make({ findings: [suspicion], incomplete: [], guidance: {} })
      const changed = yield* make({
        findings: [{ ...suspicion, location }],
        incomplete: [],
        guidance: {}
      })
      const unfinished = yield* make({
        findings: [],
        incomplete: [{ path: "file.ts", check: { trait: "example", reason: { _tag: "AllowanceExhausted" } } }],
        guidance: {}
      })
      const fixed = { reported: 1, fixed: 1, dismissed: 0, remaining: 0, new: 0, unverified: 0, incomplete: 0 }
      assert.deepEqual(Report.Comparison.make({ before, after: undefined }), fixed)
      assert.deepEqual(Report.Comparison.make({ before, after: changed }), { ...fixed, new: 1 })
      assert.deepEqual(Report.Comparison.make({ before, after: before }), { ...fixed, fixed: 0, remaining: 1 })
      const partial = Report.Comparison.make({ before, after: unfinished })
      assert.deepEqual(partial, { ...fixed, fixed: 0, unverified: 1, incomplete: 1 })
      assert.strictEqual(
        Report.Comparison.render(partial, "fix"),
        "Fixed: 0. Dismissed: 0. Remaining: 0. New: 0. Unverified: 1. Verification incomplete (1 unfinished check)."
      )
      const evidence = Reason.make("Encoded input")
      const after = yield* make({
        incomplete: [],
        guidance: {},
        findings: [
          {
            path: suspicion.path,
            trait: suspicion.trait,
            threshold: Threshold.standard,
            scores: TestScores.make(1, 0.1),
            verdict: { _tag: "Dismissed", reason: evidence }
          }
        ]
      })
      const dismissed = Report.Comparison.make({ before, after })
      assert.deepEqual(Report.Comparison.make({ before, after, acceptedIds: new Set() }), fixed)
      assert.deepEqual(
        Report.Comparison.make({ before, after: changed, acceptedIds: new Set([Report.FindingId.make(1)]) }),
        {
          ...fixed,
          fixed: 0,
          dismissed: 1,
          new: 1
        }
      )
      assert.strictEqual(Report.Comparison.make({ before: after, after }).dismissed, 0)
      assert.deepEqual(dismissed, { ...fixed, fixed: 0, dismissed: 1 })
      assert.strictEqual(Report.Comparison.render(dismissed, "review"), "Reported: 1 · Dismissed: 1 · Remaining: 0")
    })
  )

  it.effect("renders a dismissed finding at its location and asks for no attention", () =>
    Effect.gen(function* () {
      const make = S.decodeEffect(Report.Report)
      const finding = {
        path: "file.ts",
        trait: "example",
        threshold: Threshold.standard,
        scores: TestScores.make(1, 0.1),
        verdict: { _tag: "Dismissed", reason: "Encoded input" }
      } as const
      const whole = yield* make({ findings: [finding], incomplete: [], guidance: {} })
      const text = yield* Report.render(whole)
      assert.strictEqual(text, "file.ts  dismissed  example")
      assert.isFalse(Report.needsAttention(whole))
      const localized = yield* make({ findings: [{ ...finding, location }], incomplete: [], guidance: {} })
      const rendered = yield* Report.render(localized)
      assert.strictEqual(rendered, "file.ts:2:5-3:1  dismissed  example")
    })
  )

  it.effect("reports every uncertain segment in the order checked across files", () =>
    Effect.gen(function* () {
      const run = yield* pipe(
        {
          context: {
            model: "openai/example",
            threshold: Threshold.standard,
            traits: [{ ...example, content: { ...example.content, subject: "Callbacks" } }]
          },
          files: {
            "first.ts": {
              read: { _tag: "Read", digest },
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
              read: { _tag: "Read", digest },
              traits: {
                "traits/example.md": {
                  _tag: "Assessed",
                  assessment: { segments: [{ scores: TestScores.make(0.95, 0.45) }] }
                }
              }
            }
          }
        },
        S.decodeEffect(Check.CheckResult)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.include(report.findings[3]?.verdict, { _tag: "Uncertain", reason: "conformance" })
      assert.deepEqual(Report.ReviewInput.fromReport(report), { files: [], guidance: {} })
      assert.deepEqual<unknown>(Report.Uncertain.fromReport(report), {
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
            { path: "second.ts", reason: "conformance", scores: TestScores.make(0.95, 0.45) }
          ]
        }
      })
      assert.isTrue(pipe(report, S.is(Report.Report)))
      assert.isFalse(Report.hasIncomplete(report))
      assert.isFalse(Report.hasSuspicions(report))
      const rendered = yield* Report.render(report)
      const groups = Report.Uncertain.fromReport(report)
      assert.isDefined(groups)
      assert.deepEqual(Report.Uncertain.settled(groups, run), { resolved: 0, suspicions: 0, unverified: 0 })
      const later = yield* pipe(
        {
          context: {
            model: "openai/example",
            threshold: Threshold.standard,
            traits: [example]
          },
          files: {
            "first.ts": {
              read: { _tag: "Read", digest },
              traits: {
                "traits/example.md": {
                  _tag: "Assessed",
                  assessment: {
                    segments: [
                      { location: "2:5-3:1", scores: TestScores.make(1, 0.1) },
                      { location: "2:5-3:1", scores: TestScores.make(1, 0.9) },
                      { scores: TestScores.make(1, 0.9) }
                    ]
                  }
                }
              }
            }
          }
        },
        S.decodeEffect(Check.CheckResult)
      )
      assert.deepEqual(Report.Uncertain.settled(groups, later), { resolved: 1, suspicions: 1, unverified: 3 })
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
          context: {
            model: "openai/example",
            threshold: Threshold.standard,
            traits: [{ ...example, content: { ...example.content, subject: "Callbacks" } }, other]
          },
          files: {
            "clean.ts": {
              read: { _tag: "Read", digest },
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
        S.decodeEffect(Check.CheckResult)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.deepEqual(
        Array.map(report.findings, (finding) => finding.verdict._tag),
        ["Conforming", "NotApplicable"]
      )
      assert.isFalse(Report.needsAttention(report))
    })
  )

  it.effect("serializes whole-file and localized suspicions with guidance for only the traits they violate", () =>
    Effect.gen(function* () {
      const run = yield* pipe(
        {
          context: {
            model: "openai/example",
            threshold: Threshold.standard,
            traits: [{ ...example, content: { ...example.content, subject: "Callbacks" } }, other]
          },
          files: {
            "clean.ts": {
              read: { _tag: "Read", digest },
              traits: { "traits/example.md": excluded, "traits/other.md": excluded }
            },
            "example.ts": {
              read: { _tag: "Read", digest },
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
        S.decodeEffect(Check.CheckResult)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.isFalse(Report.hasIncomplete(report))
      const repeat = yield* Report.make(run).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.deepEqual(
        Array.map(Report.Finding.suspicions(repeat), (finding) => finding.suspicion.metadata.id),
        [1, 2]
      )
      const summary = Report.ReviewInput.fromReport(report)
      assert.deepInclude(report.findings[0]?.verdict, {
        _tag: "Suspicion",
        metadata: { id: Report.FindingId.make(1), dismissible: false }
      })
      const json = yield* pipe(summary, JsonString.encode(Report.ReviewInput.ReviewInput))
      const serialized = yield* pipe(json, JsonString.decode(S.Unknown))
      assert.deepEqual<unknown>(serialized, {
        files: [
          {
            path: "example.ts",
            suspicions: [
              {
                metadata: { id: 1, dismissible: false },
                trait: "traits/example.md",
                conformance: 0.2,
                threshold: Threshold.standard
              },
              {
                metadata: { id: 2, dismissible: false },
                trait: "traits/example.md",
                location,
                conformance: 0.44,
                threshold: Threshold.standard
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
        "example.ts  suspicion  traits/example.md\nexample.ts:2:5-3:1  suspicion  traits/example.md"
      )
    })
  )

  it.effect("does not treat model timeouts as unfunded checks", () =>
    Effect.gen(function* () {
      const report = yield* pipe(
        {
          findings: [],
          incomplete: [{ path: "a.ts", check: { trait: "traits/example.md", reason: { _tag: "ModelTimeout" } } }],
          guidance: {}
        },
        S.decodeEffect(Report.Report)
      )
      assert.isFalse(Report.hasUnfundedChecks(report))
    })
  )

  it.effect("explains incomplete checks to users and agents and keeps the findings made before they stopped", () =>
    Effect.gen(function* () {
      const reason = IncompleteAssessmentReason.IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
      const run = yield* pipe(
        {
          context: {
            model: "openai/example",
            threshold: Threshold.standard,
            traits: [example, other]
          },
          files: {
            "a.ts": {
              read: { _tag: "Read", digest },
              traits: { "traits/example.md": { _tag: "Incomplete", reason }, "traits/other.md": excluded }
            },
            "b.ts": {
              read: { _tag: "Read", digest },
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
        S.decodeEffect(Check.CheckResult)
      )
      const report = yield* Report.make(run).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(report)
      assert.isTrue(Report.hasIncomplete(report))
      assert.isTrue(Report.hasUnfundedChecks(report))
      assert.deepEqual<unknown>(Report.ReviewInput.fromReport(report).files, [
        { path: "a.ts", incomplete: [{ trait: "traits/example.md", reason }] },
        {
          path: "b.ts",
          suspicions: [
            {
              metadata: { id: 1, dismissible: false },
              trait: "traits/example.md",
              location,
              conformance: 0.1,
              threshold: Threshold.standard
            }
          ],
          incomplete: [{ trait: "traits/example.md", reason }]
        }
      ])
      assert.hasAllKeys(report.guidance, ["traits/example.md"])
      const text = yield* Report.render(report)
      assert.include(text, "a.ts  incomplete  traits/example.md — The decision model allowance was exhausted.")
      assert.include(text, "b.ts:2:5-3:1  suspicion  traits/example.md")
      const prompt = yield* Review.toPrompt(report, "fix")
      assert.include(prompt, '"id": 1')
      assert.include(prompt, '"dismissible": false')
      assert.include(prompt, '"_tag": "AllowanceExhausted"')
      assert.notInclude(prompt, "The decision model allowance was exhausted.")
      assert.include(prompt, '"purpose": "Explain why."')
    })
  )
})
