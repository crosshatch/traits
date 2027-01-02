import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import * as AiError from "effect/ai/AiError"
import * as DecisionModel from "effect/ai/DecisionModel"
import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import * as CliError from "effect/cli/CliError"
import * as Command from "effect/cli/Command"
import * as TerminalCapabilities from "effect/cli/TerminalCapabilities"
import * as Console from "effect/Console"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Record from "effect/Record"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"
import * as Sink from "effect/Sink"
import * as Stdio from "effect/Stdio"
import * as String from "effect/String"
import * as Tracer from "effect/Tracer"

import * as Agent from "../Agent/index.ts"
import { IncompleteAssessmentReason, SegmentAssessment } from "../Assessment/index.ts"
import * as Check from "../Check/index.ts"
import * as After from "../Cli/commands/check/After.ts"
import { check } from "../Cli/commands/check/check.ts"
import { IncompleteCheckError, IncompleteCheckErrorReason } from "../Cli/commands/check/IncompleteCheckError.ts"
import { printReport } from "../Cli/commands/check/printReport.ts"
import { Verbose } from "../Cli/Flags.ts"
import { DatabaseProvider } from "../Database/index.ts"
import * as Git from "../Git/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as Report from "../Report/index.ts"
import * as Review from "../Review/index.ts"
import { Threshold, Reason } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Trait from "../Trait/index.ts"
import { TraitsConfig } from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as JsonString from "../util/JsonString.ts"
import * as Registry from "./Registry.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TempStore from "./TempStore.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestTracer from "./TestTracer.ts"
import * as TestUserDirectories from "./TestUserDirectories.ts"

const digest = String.repeat("a", 64)
const assessed = {
  read: { _tag: "Read", digest },
  traits: {
    "traits/different-filename.trait": {
      _tag: "Assessed",
      assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
    }
  }
}
const snapshot = pipe(
  {
    context: {
      model: "openai/example",
      threshold: Threshold.standard,
      traits: [
        {
          pin: { path: "traits/different-filename.trait", digest },
          content: { name: "example", purpose: "Explain why.", assertion: "Check this." }
        }
      ]
    },
    files: { "file.ts": assessed, "a.ts": assessed, "b.ts": assessed }
  },
  S.decodeUnknownEffect(Check.CheckResult)
)

const afterServices = Layer.mergeAll(
  Layer.succeed(Verbose, false),
  CryptoDigest.layerWebCrypto,
  TempStore.layer,
  DefaultSegmenter.layer,
  TestDatabase.layerFromTemporaryDirectory,
  Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => Effect.die("Unexpected model call") }))
).pipe(Layer.provideMerge(NodeServices.layer))

const incomplete = {
  path: "other.ts",
  check: {
    trait: "traits/different-filename.trait",
    reason: IncompleteAssessmentReason.IncompleteAssessmentReason.cases.ModelUnavailable.make({})
  }
} as const
const report = pipe(
  {
    incomplete: [incomplete],
    findings: [
      {
        path: "file.ts",
        trait: "traits/different-filename.trait",
        threshold: Threshold.standard,
        scores: TestScores.make(1, 0.1),
        verdict: { _tag: "Suspicion", metadata: { id: 1, dismissible: true } }
      }
    ],
    guidance: { "traits/different-filename.trait": { purpose: "Explain why.", assertion: "Check this." } }
  },
  S.decodeEffect(Report.Report)
)

describe("check --review", () => {
  it.effect("prints relevant definitions directly below each table", () =>
    Effect.gen(function* () {
      const output: Array<string> = []
      const saved = yield* pipe(
        {
          incomplete: [],
          guidance: {},
          findings: [
            {
              path: "file.ts",
              trait: "traits/different-filename.trait",
              threshold: Threshold.standard,
              scores: TestScores.make(1, 0.1),
              verdict: { _tag: "Dismissed", reason: "Already encoded." }
            },
            {
              path: "file.ts",
              trait: "another",
              threshold: Threshold.standard,
              scores: TestScores.make(1, 0.9),
              verdict: { _tag: "Conforming" }
            },
            {
              path: "file.ts",
              trait: "other",
              threshold: Threshold.standard,
              scores: TestScores.make(0),
              verdict: { _tag: "NotApplicable" }
            }
          ]
        },
        S.decodeEffect(Report.Report)
      )
      const findings = yield* report
      const capture = Effect.provideService(Console.Console, { ...console, log: (line: string) => output.push(line) })
      yield* printReport(saved).pipe(capture)
      assert.include(output[0]!, "dismissed")
      assert.notInclude(output[0]!, "Already encoded.")
      assert.notInclude(output[0]!, "conforming")
      assert.notInclude(output[0]!, "not-applicable")
      assert.include(output[1]!, "Definitions\n\nDismissed")
      yield* printReport(saved).pipe(capture, Effect.provideService(Verbose, true))
      assert.include(output[2]!, "Already encoded.")
      assert.include(output[2]!, "conformance 0.1")
      assert.include(output[2]!, "conforming")
      assert.include(output[2]!, "not-applicable")
      assert.include(output[3]!, "Conforming")
      assert.include(output[3]!, "Not applicable")
      assert.include(output[3]!, "Dismissed")
      yield* printReport(findings).pipe(capture)
      assert.include(output[4]!, "suspicion")
      assert.include(output[5]!, "Incomplete")
      assert.include(output[5]!, "Suspicion")
      assert.lengthOf(output, 6)
    }).pipe(
      Effect.provideService(Verbose, false),
      Effect.provideService(TerminalCapabilities.TerminalCapabilities, {
        canColor: false,
        canPrompt: false,
        canAnimate: false
      })
    )
  )

  it("requires nonblank dismissal reasons of at most 2000 characters", () => {
    const valid = S.is(Reason)
    assert.isFalse(valid(" "))
    assert.isTrue(valid(String.repeat("x", 2000)))
    assert.isFalse(valid(String.repeat("x", 2001)))
  })

  it.effect("binds dismissals to original findings", () =>
    Effect.gen(function* () {
      const suspicion = { trait: "traits/different-filename.trait", threshold: Threshold.standard }
      const scores = TestScores.make(1, 0.1)
      const location = { start: { line: 2, column: 1 }, end: { line: 3, column: 1 } }
      const { guidance } = yield* report
      const source = yield* pipe(
        {
          incomplete: [incomplete],
          findings: [
            {
              path: "a.ts",
              ...suspicion,
              scores,
              verdict: { _tag: "Suspicion", metadata: { id: 1, dismissible: true } }
            },
            {
              path: "b.ts",
              ...suspicion,
              location,
              scores,
              verdict: { _tag: "Suspicion", metadata: { id: 2, dismissible: true } }
            }
          ],
          guidance
        },
        S.decodeEffect(Report.Report)
      )
      const prompt = yield* Review.toPrompt(source)
      const encoded = yield* pipe(
        String.split(prompt, "\n\n")[1] ?? "",
        JsonString.decode(Report.ReviewInput.ReviewInput)
      )
      assert.deepEqual(encoded, Report.ReviewInput.fromReport(source))
      const before = yield* snapshot
      const item = Report.indexFindings({ report: source, checkResult: before }).get(Report.FindingId.make(2))
      assert.isDefined(item)
      const dismissal = Report.pinDismissal(item, Reason.make("Encoded value"))
      assert.strictEqual(dismissal.file.path, "b.ts")
      assert.strictEqual(dismissal.trait.path, "traits/different-filename.trait")
      assert.deepEqual<unknown>(dismissal.value, {
        location,
        reason: "Encoded value"
      })
    })
  )

  it.effect("numbers all suspicions and skips confirmation when none qualify", () =>
    Effect.gen(function* () {
      const before = yield* snapshot
      const unfinished = {
        ...before,
        files: Record.map(before.files, (file) => ({
          ...file,
          traits: Record.map(file.traits, (outcome) =>
            outcome._tag === "Assessed"
              ? Check.TraitResult.cases.Incomplete.make({
                  reason: IncompleteAssessmentReason.IncompleteAssessmentReason.cases.ModelUnavailable.make({}),
                  partial: outcome.assessment
                })
              : outcome
          )
        }))
      }
      const source = yield* Report.make(unfinished).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(source)
      assert.isTrue(
        Array.every(Report.Finding.suspicions(source), (finding) => !finding.suspicion.metadata.dismissible)
      )
      const root = yield* TempRepo.make({})
      const skipped = yield* After.run({ before: unfinished, report: source }).pipe(
        Effect.provide(TempRepo.layer(root))
      )
      assert.strictEqual(skipped.report, source)
      const mixed = yield* pipe(
        {
          context: { model: "openai/example", threshold: Threshold.standard, traits: before.context.traits },
          files: {
            "a.ts": {
              read: { _tag: "Read", digest },
              traits: {
                "traits/different-filename.trait": {
                  _tag: "Incomplete",
                  reason: { _tag: "ModelUnavailable" },
                  partial: assessed.traits["traits/different-filename.trait"].assessment
                }
              }
            },
            "b.ts": assessed
          }
        },
        S.decodeUnknownEffect(Check.CheckResult)
      )
      const findings = yield* Report.make(mixed).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(findings)
      assert.deepEqual(
        Array.map(Report.Finding.suspicions(findings), ({ suspicion }) => [
          suspicion.metadata.id,
          suspicion.metadata.dismissible
        ]),
        [
          [1, false],
          [2, true]
        ]
      )
      assert.deepEqual(Array.fromIterable(Report.indexFindings({ report: findings, checkResult: mixed }).keys()), [2])
    }).pipe(Effect.scoped, Effect.provideService(Agent.Agent, TestAgent.unexpected), Effect.provide(afterServices))
  )

  it.effect(
    "runs the review once and exits based on the remaining findings",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const trait = yield* pipe(
          { name: "example", purpose: "Example", subject: "Example files.", assertion: "Avoid bad.", content: "bad" },
          S.decodeEffect(Trait.Trait)
        )
        const frontmatter = yield* pipe(trait, JsonString.encode(Trait.Trait))
        const markdown = `---\n${frontmatter}\n---\n`
        const resolved = yield* Trait.resolve({ path: "traits/example.trait", content: markdown })
        const segment = yield* TestDatabase.segmentDigest("file.ts", "bad")
        const snapshot = (applicability: number, conformance = 0.1) => ({
          of: { path: "file.ts", segment, criteria: resolved.pin.digest },
          model: "openai/example",
          scores: TestScores.make(applicability, conformance)
        })
        const dismissal = "Review complete.\n#1 is a false positive. Encoded value."
        const conflicting = "Review complete.\n#2 is a false positive. Encoded value."
        for (const [evidence, expected, uncertain = false] of [
          ["", 0, true],
          [dismissal, 0],
          ["Genuine suspicion.", 1],
          ["malformed", 2],
          [conflicting, 1],
          ["", 2]
        ] as const) {
          const config = yield* pipe(
            {
              models: { decision: "openai/example" },
              include: ["file.ts"],
              agent: {
                command: process.execPath,
                args: [
                  "-e",
                  "const fs = require('node:fs'); const prompt = fs.readFileSync(0, 'utf8'); if (!prompt.includes('read-only')) process.exit(1); process.stdout.write(process.argv[1])",
                  evidence
                ]
              }
            },
            JsonString.encode(S.toEncoded(TraitsConfig))
          )
          const root = yield* TempRepo.make({
            "traits.json": config,
            "file.ts": "bad",
            ".env": "OPENAI_API_KEY=test",
            "traits/example.trait": markdown
          })
          const saved = TestDatabase.layerFromDirectory(root)
          yield* TestDatabase.seed({ decisions: [snapshot(uncertain ? 0.5 : 1)] }).pipe(Effect.provide(saved))
          const chooseLine = evidence === dismissal || evidence === conflicting
          const messages: Array<string> = []
          const output: Array<string> = []
          const { tracer, attributes } = TestTracer.make()
          const run = (...flags: Array<string>) =>
            pipe(
              [...flags, "--dotenv", path.join(root, ".env")],
              Command.runWith(
                check.pipe(
                  Command.provide(
                    Layer.mergeAll(
                      Git.layer,
                      TraitsSession.layer,
                      Layer.succeed(DatabaseProvider, LocalDatabase.layerFromGitRoot)
                    )
                  )
                ),
                { version: "test" }
              ),
              Effect.provideService(Tracer.Tracer, tracer),
              Effect.provide([
                Registry.layer(() =>
                  Response.json({
                    answers:
                      evidence === "malformed"
                        ? []
                        : [
                            {
                              type: "choice",
                              name: "finding1",
                              choice: chooseLine ? "line2" : "none",
                              confidence: 1,
                              probabilities: [
                                { value: "none", probability: chooseLine ? 0 : 1 },
                                { value: "line1", probability: 0 },
                                ...(chooseLine ? [{ value: "line2", probability: 1 }] : [])
                              ]
                            }
                          ],
                    usage: { input_tokens: 12, output_tokens: 3 }
                  })
                ),
                Stdio.layerTest({ stdout: () => Sink.forEach(() => Effect.die("Unexpected raw agent output")) }),
                TestUserDirectories.layer
              ]),
              Effect.provideService(TerminalCapabilities.TerminalCapabilities, {
                canColor: false,
                canPrompt: false,
                canAnimate: false
              }),
              Effect.provideService(Console.Console, {
                ...console,
                log: (line: string) => output.push(line),
                error: (line: string) => messages.push(line)
              }),
              Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(root, ...parts) }),
              Effect.match({ onFailure: Runtime.getErrorExitCode, onSuccess: () => 0 })
            )
          const result = yield* run("--review")
          assert.strictEqual(attributes("Cli.Check")?.get("traits.review"), true)
          if (!uncertain) {
            assert.strictEqual(attributes("Agent.run")?.get("traits.agent.name"), "custom")
            assert.strictEqual(attributes("Agent.run")?.get("traits.agent.exit_code"), 0)
            assert.strictEqual(attributes("Agent.run")?.get("traits.agent.spawned"), true)
            assert.isFalse(attributes("Agent.run")?.has("traits.agent.timeout_ms") ?? true)
            assert.isFalse(attributes("Progress.track")?.has("traits.agent.exit_code") ?? false)
          }
          if (evidence === dismissal) {
            assert.strictEqual(attributes("Review.dismissalsFromReply")?.get("traits.dismissals.extracted"), 1)
            assert.strictEqual(attributes("Review.acceptDismissals")?.get("traits.dismissals.accepted"), 1)
            assert.strictEqual(attributes("Cli.Check")?.get("traits.suspicions.after"), 0)
          }
          assert.strictEqual(Array.some(messages, String.includes(" + unknown agent costs")), !uncertain)
          if (uncertain) {
            assert.strictEqual(result, 0)
            const expectedOutput = [
              "file.ts\n  uncertain  traits/example.trait\n",
              "Definitions\n\nUncertain  The model was unsure whether the trait applies or holds.\n",
              "1 uncertain finding."
            ]
            assert.deepEqual(output, expectedOutput)
            output.length = 0
            const defaultResult = yield* run()
            assert.strictEqual(defaultResult, 0)
            assert.deepEqual(output, expectedOutput)
            output.length = 0
            const verboseResult = yield* run("--review", "--verbose")
            assert.strictEqual(verboseResult, 0)
            assert.include(Array.join(output, "\n"), "uncertain  traits/example.trait")
            assert.lengthOf(Array.filter(output, String.includes("Definitions")), 1)
            assert.include(Array.join(output, "\n"), "Subject:")
            assert.include(Array.join(output, "\n"), "Assertion:")
            assert.include(Array.join(output, "\n"), "review subject")
            const edited = yield* fs.exists(path.join(root, "edits"))
            assert.isFalse(edited)
            assert.isFalse(Array.some(messages, String.includes("Checking 1 suspicion")))
            continue
          }
          const source = yield* fs.readFileString(path.join(root, "file.ts"))
          assert.strictEqual(source, "bad")
          if (String.isNonEmpty(evidence)) {
            assert.notInclude(Array.join(output, "\n"), evidence)
            assert.include(Array.join(messages, "\n"), evidence)
          }
          assert.notInclude(Array.join(output, "\n"), "Encoded value")
          assert.strictEqual(result, expected)
          const stored = yield* TestDatabase.assessed.pipe(
            Effect.flatMap(JsonString.encode(S.Array(S.toEncoded(SegmentAssessment)))),
            Effect.provide(saved)
          )
          const dismissed = expected === 0
          assert.strictEqual(
            Array.some(output, String.includes("file.ts\n  dismissed  traits/example.trait")),
            dismissed
          )
          assert.strictEqual(Array.some(output, String.includes("Definitions\n\nDismissed")), dismissed)
          assert.strictEqual(
            Array.some(output, String.includes("The reviewer marked the suspicion as a false positive.")),
            dismissed
          )
          assert.strictEqual(String.includes(stored, "Encoded value"), dismissed)
          assert.strictEqual(
            Array.some(messages, String.includes("Reported: 1 · Dismissed: 1 · Remaining: 0")),
            dismissed
          )
          const previousCount = messages.length
          const previousOutput = output.length
          const next = yield* run()
          assert.notInclude(Array.join(Array.drop(messages, previousCount), "\n"), "unknown agent costs")
          assert.strictEqual(next, dismissed ? 0 : 1)
          assert.strictEqual(
            Array.some(
              Array.drop(output, previousOutput),
              String.includes("file.ts\n  dismissed  traits/example.trait")
            ),
            dismissed
          )
          assert.include(stored, '"conformance": 0.1')
          if (dismissed) {
            assert.isTrue(Array.some(messages, String.includes("cost unavailable + unknown agent costs")))
          }
        }
      }).pipe(
        Effect.scoped,
        Effect.provide([
          NodeServices.layer,
          CryptoDigest.layerWebCrypto,
          Registry.layerLatest("0.0.1"),
          DefaultSegmenter.layer
        ])
      ),
    30_000
  )

  it("reports the number of incomplete checks with exit code 2", () => {
    for (const [count, message] of [
      [1, "1 check could not be completed."],
      [2, "2 checks could not be completed."]
    ] as const) {
      const error = IncompleteCheckError.make({
        reason: IncompleteCheckErrorReason.cases.IncompleteChecks.make({ count })
      })
      assert.strictEqual(CliError.getUserMessage(error), message)
      assert.strictEqual(Runtime.getErrorExitCode(error), 2)
    }
  })

  it.effect("reports a failed dismissal request and stops on provider setup errors", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const before = yield* snapshot
      const findings = yield* report
      for (const [reason, tag, exitCode] of [
        [AiError.RateLimitError.make({ retryAfter: Duration.hours(1) }), "IncompleteCheckError", 2],
        [AiError.ContentPolicyError.make({ description: "private input" }), "IncompleteCheckError", 2],
        [AiError.QuotaExhaustedError.make({}), "ProviderError", 3]
      ] as const) {
        const messages: Array<string> = []
        const failure = yield* After.run({ before, report: findings }).pipe(
          Effect.provide([TempRepo.layer(root, { models: { decision: "openrouter/gpt" } }), TempStore.layer]),
          Effect.provideServiceEffect(
            DecisionModel.DecisionModel,
            DecisionModel.make({ decide: () => AiError.make({ module: "Test", method: "decide", reason }) })
          ),
          Effect.provideService(
            Agent.Agent,
            TestAgent.make(() => Effect.succeed("Evidence"))
          ),
          Effect.provideService(Console.Console, { ...console, error: (message: string) => messages.push(message) }),
          Effect.flip
        )
        assert.strictEqual(failure._tag, tag)
        assert.strictEqual(Runtime.getErrorExitCode(failure), exitCode)
        if (failure._tag === "IncompleteCheckError") {
          assert.strictEqual(failure.reason._tag, "DismissalExtractionFailed")
          if (failure.reason._tag === "DismissalExtractionFailed") {
            assert.strictEqual(failure.reason.cause.reason, reason)
          }
        }
        if (reason._tag === "ContentPolicyError") {
          assert.strictEqual(
            CliError.getUserMessage(failure),
            "The provider rejected the request under its content policy."
          )
        }
      }
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("says the agent timed out while reviewing and preserves the cause and exit code", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const before = yield* snapshot
      const suspicions = yield* report
      const cause = new Cause.TimeoutError("Operation timed out after '100ms'")
      const error = yield* After.run({ before, report: suspicions }).pipe(
        Effect.provideService(
          Agent.Agent,
          TestAgent.make(() => cause)
        ),
        Effect.provide(TempRepo.layer(root)),
        Effect.flip
      )
      assert.instanceOf(error, IncompleteCheckError)
      assert.strictEqual(error.reason._tag, "AgentTimeout")
      if (error.reason._tag === "AgentTimeout") {
        assert.strictEqual(error.reason.cause, cause)
      }
      assert.strictEqual(Runtime.getErrorExitCode(error), 2)
      assert.strictEqual(CliError.getUserMessage(error), `${cause.message} while the agent was reviewing suspicions.`)
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("skips incomplete-only runs and propagates agent failures", () => {
    const error = Agent.AgentError.make({
      reason: Agent.AgentErrorReason.cases.NotConfigured.make({})
    })
    return Effect.gen(function* () {
      const before = yield* snapshot
      const findings = yield* report
      const unfinished = yield* pipe(
        { findings: [], incomplete: [incomplete], guidance: {} },
        S.decodeEffect(Report.Report)
      )
      const fs = yield* FileSystem.FileSystem
      const root = yield* TempRepo.make({})
      const run = (input: Report.Report) =>
        After.run({ before, report: input }).pipe(Effect.provide(TempRepo.layer(root)))
      const skipped = yield* run(unfinished)
      assert.strictEqual(skipped.report, unfinished)
      const failure = yield* Effect.flip(run(findings))
      assert.strictEqual(failure, error)
      const entries = yield* fs.readDirectory(root)
      assert.deepEqual(entries, [".git"])
    }).pipe(
      Effect.scoped,
      Effect.provide(afterServices),
      Effect.provideService(
        Agent.Agent,
        TestAgent.make(() => error)
      )
    )
  })
})
