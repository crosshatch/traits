import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import {
  Array,
  Cause,
  Console,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Match,
  Path,
  pipe,
  Runtime,
  Schema as S,
  Sink,
  Stdio,
  String,
  Tracer
} from "effect"
import { AiError, DecisionModel } from "effect/ai"
import { CliError, Command, TerminalCapabilities } from "effect/cli"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Agent from "../Agent/index.ts"
import { IncompleteAssessmentReason } from "../Assessment/index.ts"
import * as Check from "../Check/index.ts"
import * as After from "../Cli/commands/check/After.ts"
import { check } from "../Cli/commands/check/check.ts"
import { fixInconclusives } from "../Cli/commands/check/fixInconclusives.ts"
import { IncompleteCheckError, IncompleteCheckErrorReason } from "../Cli/commands/check/IncompleteCheckError.ts"
import { printReport } from "../Cli/commands/check/printReport.ts"
import { Verbose } from "../Cli/Flags.ts"
import { DatabaseProvider } from "../Database/index.ts"
import * as Evolution from "../Evolution/index.ts"
import * as GitRoot from "../Git/GitRoot.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as Report from "../Report/index.ts"
import * as Review from "../Review/index.ts"
import { Threshold, Digest, Reason, Money } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as JsonString from "../util/JsonString.ts"
import * as Registry from "./Registry.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestAgent from "./TestAgent.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"
import * as TestTracer from "./TestTracer.ts"

const project = Layer.mergeAll(
  GitRoot.layer,
  TraitsSession.layer,
  Layer.succeed(DatabaseProvider, LocalDatabase.layerFromGitRoot)
)

const digest = String.repeat("a", 64)
const assessed = {
  digest,
  traits: {
    "traits/different-filename.md": {
      _tag: "Assessed",
      assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
    }
  }
}
const snapshot = pipe(
  {
    model: "openai/example",
    threshold: Threshold.standard,
    traits: [
      {
        pin: { path: "traits/different-filename.md", digest },
        content: { name: "example", purpose: "Explain why.", assertion: "Check this." }
      }
    ],
    files: { "file.ts": assessed, "a.ts": assessed, "b.ts": assessed }
  },
  S.decodeUnknownEffect(Check.CheckResult)
)

const afterServices = Layer.mergeAll(
  Layer.succeed(Verbose, false),
  NodeServices.layer,
  CryptoDigest.layerWebCrypto,
  TempAllowance.layer(),
  DefaultSegmenter.layer,
  TestDatabase.temporary,
  Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => Effect.die("Unexpected model call") }))
)

const incomplete = {
  path: "other.ts",
  trait: "traits/different-filename.md",
  reason: IncompleteAssessmentReason.IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
} as const
const report = pipe(
  {
    incomplete: [incomplete],
    findings: [
      {
        path: "file.ts",
        trait: "traits/different-filename.md",
        scores: TestScores.make(1, 0.1),
        threshold: Threshold.standard,
        verdict: { _tag: "Violation", id: 1, dismissible: true }
      }
    ],
    guidance: { "traits/different-filename.md": { purpose: "Explain why.", assertion: "Check this." } }
  },
  S.decodeEffect(Report.Report)
)

const uncertainReport = pipe(
  {
    incomplete: [],
    guidance: {},
    findings: [
      {
        path: "file.ts",
        trait: "traits/example.md",
        threshold: Threshold.standard,
        scores: TestScores.make(0.5, 1),
        verdict: { _tag: "Inconclusive", reason: "applicability" }
      }
    ]
  },
  S.decodeEffect(Report.Report)
)

describe("check --after", () => {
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
              trait: "traits/different-filename.md",
              scores: TestScores.make(1, 0.1),
              threshold: Threshold.standard,
              verdict: { _tag: "Dismissed", reason: "Already encoded." }
            },
            {
              path: "file.ts",
              trait: "another",
              scores: TestScores.make(1, 0.9),
              threshold: Threshold.standard,
              verdict: { _tag: "Compliant" }
            },
            {
              path: "file.ts",
              trait: "other",
              scores: TestScores.make(0),
              threshold: Threshold.standard,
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
      assert.notInclude(output[0]!, "compliant")
      assert.notInclude(output[0]!, "not-applicable")
      assert.include(output[1]!, "Definitions\n\nDismissed")
      yield* printReport(saved).pipe(capture, Effect.provideService(Verbose, true))
      assert.include(output[2]!, "Already encoded.")
      assert.include(output[2]!, "adherence 0.1")
      assert.include(output[2]!, "compliant")
      assert.include(output[2]!, "not-applicable")
      assert.include(output[3]!, "Compliant")
      assert.include(output[3]!, "Not applicable")
      assert.include(output[3]!, "Dismissed")
      yield* printReport(findings).pipe(capture)
      assert.include(output[4]!, "violation")
      yield* printReport(undefined).pipe(capture)
      assert.include(output[5]!, "Incomplete")
      assert.include(output[5]!, "Violation")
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
      const violation = {
        trait: "traits/different-filename.md",
        scores: TestScores.make(1, 0.1),
        threshold: Threshold.standard
      }
      const location = { start: { line: 2, column: 1 }, end: { line: 3, column: 1 } }
      const { guidance } = yield* report
      const source = yield* pipe(
        {
          incomplete: [incomplete],
          findings: [
            { path: "a.ts", ...violation, verdict: { _tag: "Violation", id: 1, dismissible: true } },
            { path: "b.ts", ...violation, location, verdict: { _tag: "Violation", id: 2, dismissible: true } }
          ],
          guidance
        },
        S.decodeEffect(Report.Report)
      )
      const prompt = yield* Review.toPrompt(source, "fix")
      const encoded = yield* pipe(String.split(prompt, "\n\n")[1] ?? "", JsonString.decode(Report.ReviewInput))
      assert.deepEqual(encoded, Report.forReview(source))
      const before = yield* snapshot
      const item = Report.indexFindings({ report: source, checkResult: before }).get(Report.FindingId.make(2))
      assert.isDefined(item)
      const dismissal = Report.pinDismissal(item, Reason.make("Encoded value"))
      assert.strictEqual(dismissal.file.path, "b.ts")
      assert.strictEqual(dismissal.trait.path, "traits/different-filename.md")
      assert.deepEqual<unknown>(dismissal.value, {
        location,
        reason: "Encoded value"
      })
    })
  )

  it.effect("numbers all violations and skips confirmation when none qualify", () =>
    Effect.gen(function* () {
      const before = yield* snapshot
      const dynamic = {
        ...before,
        traits: Array.map(before.traits, (resolved) => ({
          ...resolved,
          content: { ...resolved.content, prelude: "Find callers." }
        }))
      }
      const source = yield* Report.make(dynamic).pipe(Effect.provide(Report.FindingIdGenerator.layer))
      assert.isDefined(source)
      assert.isTrue(Array.every(Report.Finding.violations(source), ({ violation }) => !violation.dismissible))
      const root = yield* TempRepo.make({})
      const skipped = yield* After.run({ mode: "confirm", before: dynamic, report: source }).pipe(
        Effect.provide(TempRepo.layer(root))
      )
      assert.strictEqual(skipped.report, source)
      const mixed = yield* pipe(
        {
          model: "openai/example",
          threshold: Threshold.standard,
          traits: before.traits,
          files: {
            "a.ts": {
              digest,
              traits: {
                "traits/different-filename.md": {
                  _tag: "Incomplete",
                  reason: { _tag: "AllowanceExhausted" },
                  partial: assessed.traits["traits/different-filename.md"].assessment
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
        Array.map(Report.Finding.violations(findings), ({ violation }) => [violation.id, violation.dismissible]),
        [
          [1, false],
          [2, true]
        ]
      )
      assert.deepEqual(Array.fromIterable(Report.indexFindings({ report: findings, checkResult: mixed }).keys()), [2])
    }).pipe(Effect.scoped, Effect.provideService(Agent.Agent, TestAgent.unexpected), Effect.provide(afterServices))
  )

  it.effect("sends the full report once to the edit command in the workspace", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* TempRepo.make({ "file.ts": "before" })
      const before = yield* snapshot
      const findings = yield* report
      const workspace = TempRepo.layer(root, {
        agent: {
          command: process.execPath,
          args: ["-e", "const fs = require('node:fs'); fs.appendFileSync('file.ts', fs.readFileSync(0));"],
          edit: []
        }
      })
      const remaining = yield* After.run({ mode: "fix", before, report: findings }).pipe(
        Effect.provide(Agent.layer.pipe(Layer.provideMerge(workspace)))
      )
      const content = yield* fs.readFileString(`${root}/file.ts`)
      const prompt = yield* Review.toPrompt(findings, "fix")
      assert.isUndefined(remaining.report)
      assert.strictEqual(content, `before${prompt}`)
      const entries = yield* fs.readDirectory(root)
      assert.sameMembers(entries, [".git", "file.ts"])
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("records invocation flags when validation rejects the command", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const path = yield* Path.Path
      const { tracer, attributes, spans } = TestTracer.make()
      const error = yield* pipe(
        ["--loop=2"],
        Command.runWith(check.pipe(Command.provide(project)), { version: "test" }),
        Effect.provideService(Tracer.Tracer, tracer),
        Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(root, ...parts) }),
        Effect.flip
      )
      assert.strictEqual(error._tag, "LoopRequiresFixError")
      const invocation = attributes("Cli.Check")
      assert.strictEqual(invocation?.get("traits.loop"), "2")
      assert.strictEqual(invocation?.get("traits.fix_violations"), false)
      assert.isFalse(invocation?.has("traits.stop_reason"))
      assert.isFalse(Array.some(spans, (span) => span.name === "Check.check"))
    }).pipe(
      Effect.scoped,
      Effect.provide([
        NodeServices.layer,
        CryptoDigest.layerWebCrypto,
        Registry.layerLatest("0.0.1"),
        DefaultSegmenter.layer
      ])
    )
  )

  const runPermissionCases = () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const trait = yield* pipe(
        { name: "example", purpose: "Example", subject: "Example files.", assertion: "Avoid bad.", content: "bad" },
        S.decodeEffect(Trait.Trait)
      )
      const frontmatter = yield* JsonString.stringifyUnknownEffect(trait)
      const markdown = `---\n${frontmatter}\n---\n`
      const resolved = yield* Trait.resolve({ path: "traits/example.md", content: markdown })
      const digest = yield* pipe("bad", Digest.fromJson(S.String))
      const snapshot = (applicability: number, adherence = 0.1) => ({
        path: "file.ts",
        traitPath: "traits/example.md",
        model: "openai/example",
        fileDigest: digest,
        criteriaDigest: resolved.pin.digest,
        assessment: { segments: [{ scores: TestScores.make(applicability, adherence) }] }
      })
      const state = snapshot(1)
      const uncertainSubject = snapshot(0.5)
      const uncertainAssertion = snapshot(1, 0.49)
      // A clean edit stops matching, an unchanged file hits the cache, and a
      // changed match requires a fresh decision from the offline HTTP stub.
      const dismissal = "Review complete.\n#1 is a false positive. Encoded value."
      const conflicting = "Review complete.\n#2 is a false positive. Encoded value."
      for (const [mode, editedContent, expected, evidence = "", inconclusive = false] of [
        ["fix", "bad", 0, "", true],
        ["confirm", "bad", 0, "", true],
        ["fix", "good", 0],
        ["fix", "bad", 1],
        ["fix", "still bad", 2],
        ["fix", "bad", 2, "malformed"],
        ["fix", "still bad", 2, dismissal],
        ["fix", "bad", 0, dismissal],
        ["confirm", "bad", 0, dismissal],
        ["confirm", "bad", 1, "Genuine violation."],
        ["confirm", "bad", 2, "malformed"],
        ["confirm", "bad", 2, conflicting],
        ["confirm", "bad", 2, ""]
      ] as const) {
        const config = yield* JsonString.stringifyUnknownEffect({
          models: { decision: "openai/example" },
          include: ["file.ts"],
          agent: {
            command: process.execPath,
            args: ["-e"],
            read: [
              "const fs = require('node:fs'); const prompt = fs.readFileSync(0, 'utf8'); if (!prompt.includes('read-only')) process.exit(1); process.stdout.write(process.argv[1])",
              evidence
            ],
            ...(mode === "fix" && {
              edit: [
                "const fs = require('node:fs'); const prompt = fs.readFileSync(0, 'utf8'); fs.appendFileSync('edits', 'x'); fs.writeFileSync('file.ts', process.argv[1]); process.stdout.write(process.argv[2])",
                editedContent,
                evidence
              ]
            })
          }
        })
        const root = yield* TempRepo.make({
          "traits.json": config,
          "file.ts": "bad",
          ".env": "OPENAI_API_KEY=test",
          "traits/example.md": markdown
        })
        const saved = TestDatabase.layerAt(root)
        const initial = Match.value({ inconclusive, mode }).pipe(
          Match.when({ inconclusive: false }, () => state),
          Match.when({ mode: "fix" }, () => uncertainAssertion),
          Match.orElse(() => uncertainSubject)
        )
        yield* TestDatabase.seed([initial]).pipe(Effect.provide(saved))
        const chooseLine = evidence === dismissal || evidence === conflicting
        const messages: Array<string> = []
        const output: Array<string> = []
        const { tracer, attributes } = TestTracer.make()
        const run = (...flags: Array<string>) =>
          pipe(
            [...flags, "--allowance", "-1", "--dotenv", path.join(root, ".env")],
            Command.runWith(check.pipe(Command.provide(project)), { version: "test" }),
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
              Stdio.layerTest({ stdout: () => Sink.forEach(() => Effect.die("Unexpected raw agent output")) })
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
        const flags = mode === "fix" ? ["--fix-violations"] : ["--after", "confirm"]
        const result = yield* run(...flags)
        assert.strictEqual(attributes("Cli.Check")?.get("traits.fix_violations"), mode === "fix")
        if (!inconclusive) {
          assert.strictEqual(attributes("Agent.run")?.get("traits.agent.name"), "custom")
          assert.strictEqual(attributes("Agent.run")?.get("traits.agent.exit_code"), 0)
          assert.strictEqual(attributes("Agent.run")?.get("traits.agent.permission"), mode === "fix" ? "edit" : "read")
          assert.strictEqual(attributes("Agent.run")?.get("traits.agent.spawned"), true)
          assert.isFalse(attributes("Agent.run")?.has("traits.agent.timeout_ms") ?? true)
          assert.isFalse(attributes("Progress.track")?.has("traits.agent.exit_code") ?? false)
        }
        if (mode === "fix" && editedContent === "bad" && !inconclusive) {
          assert.strictEqual(attributes("Check.check")?.get("traits.assessments.cached"), 1)
          assert.strictEqual(attributes("Check.check")?.get("traits.assessments.completed"), 1)
          assert.strictEqual(attributes("Cli.Check.FixPass")?.get("traits.violations.before"), 1)
        }
        if (editedContent === "still bad") {
          assert.strictEqual(attributes("Check.check")?.get("traits.assessments.incomplete"), 1)
          assert.isFalse(attributes("Cli.Check")?.has("traits.stop_reason"))
        }
        if (evidence === dismissal && editedContent === "bad") {
          assert.strictEqual(attributes("Review.dismissalsFromReply")?.get("traits.dismissals.extracted"), 1)
          assert.strictEqual(attributes("Review.acceptDismissals")?.get("traits.dismissals.accepted"), 1)
          assert.strictEqual(attributes("Cli.Check")?.get("traits.violations.after"), 0)
        }
        if (evidence === conflicting) assert.isFalse(attributes("Cli.Check")?.has("traits.stop_reason"))
        assert.strictEqual(Array.some(messages, String.includes(" + unknown agent costs")), !inconclusive)
        if (inconclusive) {
          assert.strictEqual(result, 0)
          const expectedOutput = [
            "file.ts\n  inconclusive  traits/example.md\n",
            "Definitions\n\nInconclusive  The model was unsure whether the trait applies or holds.\n",
            "1 inconclusive finding."
          ]
          assert.deepEqual(output, expectedOutput)
          output.length = 0
          const defaultResult = yield* run()
          assert.strictEqual(defaultResult, 0)
          assert.deepEqual(output, expectedOutput)
          output.length = 0
          const verboseResult = yield* run(...flags, "--verbose")
          assert.strictEqual(verboseResult, 0)
          assert.include(Array.join(output, "\n"), "inconclusive  traits/example.md")
          assert.lengthOf(Array.filter(output, String.includes("Definitions")), 1)
          assert.include(Array.join(output, "\n"), "Subject:")
          assert.include(Array.join(output, "\n"), "Assertion:")
          assert.include(Array.join(output, "\n"), `review ${mode === "fix" ? "assertion" : "subject"}`)
          const edited = yield* fs.exists(path.join(root, "edits"))
          assert.isFalse(edited)
          assert.isFalse(Array.some(messages, String.includes("Checking 1 violation")))
          continue
        }
        if (mode === "fix") {
          const edits = yield* fs.readFileString(path.join(root, "edits"))
          assert.strictEqual(edits, "x")
          assert.lengthOf(
            Array.filter(output, String.includes("file.ts\n  violation  traits/example.md")),
            expected === 1 ? 1 : 0
          )
          assert.isTrue(Array.some(messages, String.includes("Running fix agent for 1 violation across 1 file")))
          assert.isTrue(Array.some(messages, String.includes("Verifying fixes…")))
          assert.notInclude(output, "Verifying fixes…")
          if (expected === 1) {
            output.length = 0
            const verboseResult = yield* run(...flags, "--verbose", "--loop")
            assert.strictEqual(attributes("Cli.Check")?.get("traits.stop_reason"), "unchanged")
            assert.strictEqual(attributes("Cli.Check.FixPass")?.get("traits.fix.pass"), 1)
            assert.include(Array.join(messages, "\n"), "check result is unchanged")
            assert.strictEqual(verboseResult, 1)
            assert.lengthOf(Array.filter(output, String.includes("file.ts\n  violation  traits/example.md")), 2)
          }
        } else {
          const source = yield* fs.readFileString(path.join(root, "file.ts"))
          const edited = yield* fs.exists(path.join(root, "edits"))
          assert.strictEqual(source, "bad")
          assert.isFalse(edited)
        }
        if (evidence.length > 0) {
          assert.notInclude(Array.join(output, "\n"), evidence)
          assert.strictEqual(String.includes(evidence)(Array.join(messages, "\n")), mode === "confirm")
        }
        assert.notInclude(Array.join(output, "\n"), "Encoded value")
        assert.strictEqual(result, expected)
        if (evidence === conflicting) {
          assert.lengthOf(Array.filter(messages, String.includes("Conflicting finding IDs in dismissal evidence.")), 1)
          assert.isFalse(Array.some(messages, String.includes("could not be completed.")))
        }
        if (mode === "fix" && evidence === "malformed") {
          assert.isTrue(Array.some(messages, String.includes("Fixed: 0.")))
        }
        const stored = yield* TestDatabase.assessments.pipe(
          Effect.map((value) => JSON.stringify(value)),
          Effect.provide(saved)
        )
        const dismissed = editedContent === "bad" && expected === 0
        assert.strictEqual(Array.some(output, String.includes("file.ts\n  dismissed  traits/example.md")), dismissed)
        assert.strictEqual(Array.some(output, String.includes("Definitions\n\nDismissed")), dismissed)
        assert.strictEqual(
          Array.some(output, String.includes("The reviewer marked the violation as a false positive.")),
          dismissed
        )
        assert.strictEqual(String.includes(stored, "Encoded value"), dismissed)
        const summary = mode === "fix" ? "Fixed: 0. Dismissed: 1." : "Reported: 1 · Dismissed: 1 · Remaining: 0"
        assert.strictEqual(Array.some(messages, String.includes(summary)), dismissed)
        if (mode === "confirm") {
          const previousCount = messages.length
          const previousOutput = output.length
          const next = yield* run()
          assert.notInclude(Array.join(Array.drop(messages, previousCount), "\n"), "unknown agent costs")
          assert.strictEqual(next, dismissed ? 0 : 1)
          assert.strictEqual(
            Array.some(Array.drop(output, previousOutput), String.includes("file.ts\n  dismissed  traits/example.md")),
            dismissed
          )
          assert.include(stored, '"adherence":0.1')
        }
        if (dismissed) assert.isTrue(Array.some(messages, String.includes("cost unavailable + unknown agent costs")))
      }
    }).pipe(
      Effect.scoped,
      Effect.provide([
        NodeServices.layer,
        CryptoDigest.layerWebCrypto,
        Registry.layerLatest("0.0.1"),
        DefaultSegmenter.layer
      ])
    )

  it.effect("runs the selected permission once and exits based on the remaining findings", runPermissionCases, 30_000)

  it.effect("reviews an unchanged excerpt again after a fix elsewhere in the file", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path
      const script = String.stripMargin(`
      |const fs = require("node:fs")
      |fs.readFileSync(0, "utf8")
      |const source = fs.readFileSync("file.ts", "utf8")
      |fs.writeFileSync("file.ts", source.replace("bad()", "fixed()"))
      |process.stdout.write("#1 False positive. Verified after edits. The decoder consumes this value.")
      `)
      const config = yield* JsonString.stringifyUnknownEffect({
        models: { decision: "openai/example" },
        include: ["file.ts"],
        agent: { command: process.execPath, args: ["-e", script], edit: [] }
      })
      const root = yield* TempRepo.make({
        "file.ts": "consume(encoded)\nbad()\n",
        "traits/example.md": "---\nname: example\npurpose: Example\nassertion: Avoid bad.\n---\n",
        ".env": "OPENAI_API_KEY=test",
        "traits.json": config
      })
      const answer = ({
        name,
        choice,
        labels
      }: {
        readonly name: string
        readonly choice: string
        readonly labels: Array<string>
      }) => ({
        type: "choice",
        name,
        choice,
        confidence: 1,
        probabilities: Array.map(labels, (value) => ({ value, probability: value === choice ? 1 : 0 }))
      })
      const verdicts = ["violation", "compliant", "not-applicable"]
      const lines = ["line1", "none"]
      const violation = answer({ name: "s0_t0", choice: "violation", labels: verdicts })
      const dismissal = answer({ name: "finding1", choice: "line1", labels: lines })
      const responses = [
        [violation, answer({ name: "s1_t0", choice: "violation", labels: verdicts })],
        [dismissal, answer({ name: "finding2", choice: "none", labels: lines })],
        [violation, answer({ name: "s1_t0", choice: "compliant", labels: verdicts })],
        [dismissal]
      ]
      let requests = 0
      const { tracer, spans } = TestTracer.make()
      yield* pipe(
        ["--fix-violations", "--loop=2", "--allowance", "-1", "--dotenv", path.join(root, ".env")],
        Command.runWith(check.pipe(Command.provide(project)), { version: "test" }),
        Effect.provideService(Tracer.Tracer, tracer),
        Effect.provide([
          Registry.layer(() =>
            Response.json({ answers: responses[requests++], usage: { input_tokens: 12, output_tokens: 3 } })
          )
        ]),
        Effect.provideService(Console.Console, { ...console, log: () => {}, error: () => {} }),
        Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(root, ...parts) })
      )
      assert.strictEqual(requests, responses.length)
      const reviews = Array.filter(spans, (span) => span.name === "Review.acceptDismissals")
      assert.deepEqual(
        Array.map(reviews, (span) => span.attributes.get("traits.dismissals.accepted")),
        [0, 1]
      )
      assert.deepEqual(
        Array.map(reviews, (span) => span.attributes.get("traits.dismissals.rejected")),
        [1, 0]
      )
    }).pipe(Effect.scoped, Effect.provide([NodeServices.layer, CryptoDigest.layerWebCrypto, DefaultSegmenter.layer]))
  )

  const runRefinementCases = () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      for (const [both, verbose, finalScore, loop, sourceOnly = false] of [
        [false, false, 0],
        [true, false, 1],
        [true, false, 0],
        [true, true, 0],
        [true, false, 0, "--loop=1"],
        [true, false, 0, "--loop"],
        [true, false, 0, "--loop=2"],
        [true, false, 0, "--loop=2", true],
        [true, false, 0, "--loop", true]
      ] as const) {
        const longRun = sourceOnly && loop === "--loop"
        const script = String.stripMargin(`
        |const fs = require("node:fs")
        |const prompt = fs.readFileSync(0, "utf8")
        |if (prompt.includes("Fix only genuine violations")) {
        |  const edits = fs.existsSync("calls") ? fs.readFileSync("calls", "utf8").split("fix ").length - 1 : 0
        |  fs.writeFileSync("file.ts", edits === ${longRun ? 5 : 1} ? "clean" : "after fix " + edits)
        |  fs.appendFileSync("calls", "fix ")
        |} else {
        |  if (!prompt.includes("Refine ambiguous") || !prompt.includes("file.ts") || !prompt.includes("adherence")) process.exit(1)
        |  fs.appendFileSync("calls", "refine ")
        |  console.log(JSON.stringify([{ trait: "traits/example.md", assertion: "Avoid the literal bad.", reason: "Clarify literal matches." }]))
        |}
        `)
        const config = yield* JsonString.stringifyUnknownEffect({
          models: { decision: "openai/example" },
          include: ["file.ts"],
          agent: { command: process.execPath, args: ["-e", script], edit: [] }
        })
        const root = yield* TempRepo.make({
          "traits.json": config,
          "file.ts": "bad",
          ".env": "OPENAI_API_KEY=test",
          "traits/example.md": "---\nname: example\npurpose: Example\nassertion: Avoid bad.\n---\n"
        })
        yield* Evolution.Journal.enable.pipe(Effect.provide([TestDatabase.lockAt(root), TempRepo.layer(root)]))
        const repeat = loop === "--loop" || loop === "--loop=2"
        const scores = Match.value({ sourceOnly, both }).pipe(
          Match.when({ sourceOnly: true }, () => [0, 0]),
          Match.when({ both: true }, () => [0, 0.5, finalScore]),
          Match.orElse(() => [0.5, finalScore])
        )
        if (longRun) scores.push(0, 0, 0, 0)
        if (repeat) scores.push(1)
        let requests = 0
        const messages: Array<string> = []
        const { tracer, attributes, spans } = TestTracer.make()
        const result = yield* pipe(
          [
            ...(sourceOnly ? [] : ["--fix-inconclusives"]),
            ...(loop !== undefined ? [loop] : []),
            ...(both ? ["--fix-violations"] : []),
            ...(verbose ? ["--verbose"] : []),
            "--allowance",
            "-1",
            "--dotenv",
            path.join(root, ".env")
          ],
          Command.runWith(check.pipe(Command.provide(project)), { version: "test" }),
          Effect.provideService(Tracer.Tracer, tracer),
          Effect.provide([
            Registry.layer(() => {
              const score = scores[requests++]!
              return Response.json({
                answers: [
                  {
                    type: "choice",
                    name: "s0_t0",
                    choice: score >= 0.5 ? "compliant" : "violation",
                    confidence: Math.max(score, 1 - score),
                    probabilities: [
                      { value: "compliant", probability: score },
                      { value: "violation", probability: 1 - score },
                      { value: "not-applicable", probability: 0 }
                    ]
                  }
                ],
                usage: { input_tokens: 12, output_tokens: 3 }
              })
            })
          ]),
          Effect.provideService(Console.Console, {
            ...console,
            log: (line: string) => messages.push(line),
            error: (line: string) => messages.push(line)
          }),
          Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(root, ...parts) }),
          Effect.match({ onFailure: Runtime.getErrorExitCode, onSuccess: () => 0 })
        )
        if (loop === "--loop=1") assert.strictEqual(attributes("Cli.Check")?.get("traits.stop_reason"), "pass_limit")
        if (longRun) {
          const passes = Array.filter(spans, (span) => span.name === "Cli.Check.FixPass")
          assert.deepEqual(
            Array.map(passes, (span) => span.attributes.get("traits.fix.pass")),
            [1, 2, 3, 4, 5, 6]
          )
          assert.isFalse(attributes("Cli.Check")?.has("traits.stop_reason"))
          assert.strictEqual(attributes("Cli.Check")?.get("traits.violations.after"), 0)
        }
        const transcript = Array.join(messages, "\n")
        assert.strictEqual(result, repeat || finalScore === 1 ? 0 : 1, transcript)
        assert.lengthOf(Array.filter(messages, String.includes(" + unknown agent costs")), 1)
        assert.strictEqual(requests, scores.length)
        const calls = yield* fs.readFileString(path.join(root, "calls"))
        const source = yield* fs.readFileString(path.join(root, "file.ts"))
        if (sourceOnly) {
          assert.strictEqual(calls, String.repeat("fix ", longRun ? 6 : 2))
          if (longRun) assert.include(transcript, "Fix pass 6…")
          assert.strictEqual(source, "clean")
          assert.include(transcript, "No violations remain.")
          continue
        }
        assert.include(transcript, "Trait refinement")
        if (both) {
          assert.include(transcript, "Source fixes")
          assert.match(transcript, /Source fixes.*Fixed:.*Trait refinement/su)
        }
        assert.lengthOf(Array.filter(messages, String.includes("inconclusive  traits/example.md")), verbose ? 1 : 0)
        assert.lengthOf(
          Array.filter(messages, String.includes("violation  traits/example.md")),
          (verbose ? 1 : 0) + (finalScore === 0 ? 1 : 0)
        )
        if (loop === "--loop=1") assert.include(transcript, "Fix pass limit reached (1)")
        if (repeat) {
          assert.include(transcript, `Fix pass 2${loop === "--loop" ? "" : " of 2"}…`)
          assert.include(transcript, "No violations remain.")
          assert.notInclude(transcript, "Run traits check")
        } else if (finalScore === 0) {
          assert.include(transcript, "Refinement revealed 1 new violation. Run traits check --fix-violations")
        } else {
          assert.include(transcript, "No findings remain.")
          assert.notInclude(transcript, "Run traits check")
        }
        assert.include(Array.join(messages, "\n"), "Inconclusive findings resolved: 1")
        const expected = Match.value({ repeat, both }).pipe(
          Match.when({ repeat: true }, () => ({ calls: "fix refine fix ", source: "clean" })),
          Match.when({ both: true }, () => ({ calls: "fix refine ", source: "after fix 0" })),
          Match.orElse(() => ({ calls: "refine ", source: "bad" }))
        )
        assert.strictEqual(calls, expected.calls)
        assert.strictEqual(source, expected.source)
        const journal = yield* fs.readFileString(path.join(root, "traits.journal"))
        assert.include(journal, "Clarify literal matches.")
      }
    }).pipe(Effect.scoped, Effect.provide([NodeServices.layer, CryptoDigest.layerWebCrypto, DefaultSegmenter.layer]))

  it.effect("uses verified refinement results for the exit code and subsequent fix passes", runRefinementCases, 30_000)

  it.effect("rejects unrelated, duplicate and unreasoned revisions before writing traits", () =>
    Effect.gen(function* () {
      const findings = yield* uncertainReport
      const original = "---\nname: example\npurpose: Example\nsubject: Files.\nassertion: Avoid bad.\n---\n"
      const groups = Report.inconclusive(findings)
      assert.isDefined(groups)
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const revision = '{"trait":"traits/example.md","reason":"Clarify scope.","subject":"Source files."}'
      for (const [reply, reason] of [
        [`[${revision},${revision}]`, "UnexpectedRefinement"],
        ['[{"trait":"traits/example.md","subject":"Source files."}]', "InvalidRefinements"],
        ['[{"trait":"traits/example.md","reason":"Change scope.","path":"other.ts"}]', "InvalidRefinements"],
        [
          '[{"trait":"traits/example.md","reason":"Change assertion.","assertion":"Different."}]',
          "UnexpectedRefinement"
        ]
      ] as const) {
        const root = yield* TempRepo.make({ "traits/example.md": original })
        const error = yield* Evolution.refine(groups).pipe(
          Effect.provideService(
            Agent.Agent,
            TestAgent.make(({ permission, prompt }) => {
              assert.strictEqual(permission, "read")
              assert.include(prompt, '"reason":"applicability"')
              return Effect.succeed(reply)
            })
          ),
          Effect.provide([TestDatabase.lockAt(root), TempRepo.layer(root)]),
          Effect.flip
        )
        assert.strictEqual(error._tag, "RefinementError")
        if (error._tag === "RefinementError") {
          assert.strictEqual(error.reason._tag, reason)
          assert.strictEqual(error[Runtime.errorExitCode], 2)
          assert.strictEqual(CliError.getUserMessage(error), error.message)
        }
        const unchanged = yield* fs.readFileString(path.join(root, "traits/example.md"))
        assert.strictEqual(unchanged, original)
      }
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it("reports the number of incomplete checks with exit code 2", () => {
    for (const [count, message] of [
      [1, "1 check could not be completed."],
      [2, "2 checks could not be completed."]
    ] as const) {
      const error = new IncompleteCheckError({
        reason: IncompleteCheckErrorReason.IncompleteChecks({ count })
      })
      assert.strictEqual(CliError.getUserMessage(error), message)
      assert.strictEqual(Runtime.getErrorExitCode(error), 2)
    }
  })

  it.effect("verifies fixes after a failed request but stops on provider setup errors", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const before = yield* snapshot
      const findings = yield* report
      for (const [reason, tag, exitCode] of [
        [AiError.RateLimitError.make({ retryAfter: Duration.hours(1) }), "IncompleteCheckError", 2],
        [AiError.ContentPolicyError.make({ description: "private input" }), "IncompleteCheckError", 2],
        [AiError.QuotaExhaustedError.make({}), "DecisionModelError", 3]
      ] as const) {
        const messages: Array<string> = []
        const model = yield* DecisionModel.make({
          decide: () => AiError.make({ module: "Test", method: "decide", reason })
        })
        const failure = yield* After.run({ mode: "fix", before, report: findings }).pipe(
          Effect.provide([TempRepo.layer(root), TempAllowance.layer(Money.Usd.make(10))]),
          Effect.provideService(DecisionModel.DecisionModel, model),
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
          if (failure.reason._tag === "DismissalExtractionFailed")
            assert.strictEqual(failure.reason.cause.reason, reason)
        }
        if (reason._tag === "ContentPolicyError") {
          assert.strictEqual(
            CliError.getUserMessage(failure),
            "The provider rejected the request under its content policy."
          )
        }
        assert.strictEqual(Array.some(messages, String.includes("Fixed:")), tag === "IncompleteCheckError")
      }
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("reports extraction failure when verification also fails", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "traits/broken.md": "invalid" })
      const before = yield* snapshot
      const findings = yield* report
      const messages: Array<string> = []
      const failure = yield* After.run({ mode: "fix", before, report: findings }).pipe(
        Effect.provide(TempRepo.layer(root)),
        Effect.provideService(
          Agent.Agent,
          TestAgent.make(() => Effect.succeed("Evidence"))
        ),
        Effect.provideService(Console.Console, { ...console, error: (message: string) => messages.push(message) }),
        Effect.flip
      )
      assert.strictEqual(failure._tag, "TraitResolutionError")
      assert.isTrue(Array.some(messages, String.includes("The decision model allowance was exhausted.")))
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("identifies the timed-out agent operation and preserves the cause and exit code", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        "traits/example.md": "---\nname: example\npurpose: Example\nsubject: Files.\nassertion: Avoid bad.\n---\n"
      })
      const before = yield* snapshot
      const violations = yield* report
      const uncertain = yield* uncertainReport
      const cause = new Cause.TimeoutError("Operation timed out after '100ms'")
      const [review, fix, refine] = yield* Effect.all(
        [
          Effect.flip(After.run({ mode: "confirm", before, report: violations })),
          Effect.flip(After.run({ mode: "fix", before, report: violations })),
          Effect.flip(fixInconclusives(uncertain))
        ],
        { concurrency: 1 }
      ).pipe(
        Effect.provideService(
          Agent.Agent,
          TestAgent.make(() => cause)
        ),
        Effect.provide([TestDatabase.lockAt(root), TempRepo.layer(root)])
      )
      for (const [error, activity, description] of [
        [review, "Review", "reviewing violations"],
        [fix, "Fix", "fixing source violations"],
        [refine, "Refine", "refining inconclusive traits"]
      ] as const) {
        assert.instanceOf(error, IncompleteCheckError)
        assert.strictEqual(error.reason._tag, "AgentTimeout")
        if (error.reason._tag === "AgentTimeout") {
          assert.strictEqual(error.reason.activity, activity)
          assert.strictEqual(error.reason.cause, cause)
        }
        assert.strictEqual(Runtime.getErrorExitCode(error), 2)
        assert.strictEqual(CliError.getUserMessage(error), `${cause.message} while the agent was ${description}.`)
      }
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("skips incomplete-only runs and propagates agent failures", () => {
    const error = Agent.AgentError.make({
      reason: Agent.AgentErrorReason.cases.NotConfigured.make({ permission: "edit" })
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
        After.run({ mode: "fix", before, report: input }).pipe(Effect.provide(TempRepo.layer(root)))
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
