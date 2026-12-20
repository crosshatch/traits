import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import {
  Array,
  Console,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Path,
  pipe,
  Runtime,
  Schema as S,
  Sink,
  Stdio,
  String
} from "effect"
import { AiError, DecisionModel } from "effect/ai"
import { CliError, Command, TerminalCapabilities } from "effect/cli"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Agent from "../Agent/Agent.ts"
import { DisputeReason, IncompleteAssessmentReason } from "../Assessment/index.ts"
import * as Cli from "../Cli/Cli.ts"
import * as After from "../Cli/commands/evaluate/After.ts"
import { evaluate } from "../Cli/commands/evaluate/evaluate.ts"
import { printReport } from "../Cli/commands/evaluate/printReport.ts"
import { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as Refinement from "../Refinement.ts"
import * as Report from "../Report/index.ts"
import * as Review from "../Review/index.ts"
import { defaultThreshold as threshold } from "../schema/Threshold.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsJournal from "../TraitsJournal/index.ts"
import * as Digest from "../util/Digest.ts"
import * as JsonString from "../util/JsonString.ts"
import * as Registry from "./Registry.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"

const digest = String.repeat("a", 64)
const assessed = {
  digest,
  traits: { example: { _tag: "Assessed", assessment: { segments: [{ applicability: 1, adherence: 0.1 }] } } }
}
const snapshot = S.decodeUnknownEffect(Evaluation)({
  model: "openai/example",
  threshold,
  traits: [
    {
      file: { path: "traits/example.md", digest },
      trait: { name: "example", purpose: "Explain why.", assertion: "Check this." }
    }
  ],
  files: { "file.ts": assessed, "a.ts": assessed, "b.ts": assessed }
})

const afterServices = Layer.mergeAll(
  NodeServices.layer,
  CryptoDigest.layerWebCrypto,
  TempAllowance.layer(),
  DefaultSegmenter.layer,
  TestDatabase.noStore,
  Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({ decide: () => Effect.die("Unexpected model call") }))
)

const incomplete = {
  path: "other.ts",
  incomplete: [{ trait: "example", reason: IncompleteAssessmentReason.cases.AllowanceExhausted.make({}) }]
} as const
const report = pipe(
  {
    files: [incomplete, { path: "file.ts", violations: [{ trait: "example", adherence: 0.1, threshold }] }],
    guidance: { example: { purpose: "Explain why.", assertion: "Check this." } }
  },
  S.decodeEffect(Report.Report)
)

describe("evaluate --after", () => {
  it.effect("returns definitions separately so a later report can clear them", () =>
    Effect.gen(function* () {
      const output: Array<string> = []
      const accepted = [
        { path: "file.ts", trait: Trait.TraitName.make("example"), reason: DisputeReason.make("Already encoded.") }
      ]
      const findings = yield* report
      const capture = Effect.provideService(Console.Console, { ...console, log: (line: string) => output.push(line) })
      const disputed = yield* printReport(undefined, false, accepted).pipe(capture)
      const violations = yield* printReport(findings, false).pipe(capture)
      assert.include(disputed, "Disputed")
      assert.strictEqual(violations, "")
      assert.isFalse(Array.some(output, String.includes("Definitions")))
    }).pipe(
      Effect.provideService(TerminalCapabilities.TerminalCapabilities, {
        canColor: false,
        canPrompt: false,
        canAnimate: false
      })
    )
  )

  it("requires nonblank dispute reasons of at most 2000 characters", () => {
    const valid = S.is(DisputeReason)
    assert.isFalse(valid(" "))
    assert.isTrue(valid(String.repeat("x", 2000)))
    assert.isFalse(valid(String.repeat("x", 2001)))
  })

  it.effect("binds disputes to original findings", () =>
    Effect.gen(function* () {
      const violation = { trait: "example", adherence: 0.1, threshold }
      const location = { start: { line: 2, column: 1 }, end: { line: 3, column: 1 } }
      const before = yield* snapshot
      const { guidance } = yield* report
      const source = yield* pipe(
        {
          files: [
            incomplete,
            { path: "a.ts", violations: [violation] },
            { path: "b.ts", violations: [{ ...violation, location }] }
          ],
          guidance
        },
        S.decodeEffect(Report.Report)
      )
      const { report: numbered } = Report.withFindingIds(source, before)
      const prompt = yield* Review.toPrompt(numbered, "fix")
      const encoded = yield* pipe(String.split(prompt, "\n\n")[1] ?? "", JsonString.decode(Report.Report))
      assert.deepEqual(encoded, numbered)
      assert.deepEqual<unknown>(encoded.files, [
        incomplete,
        { path: "a.ts", violations: [{ ...violation, id: 1 }] },
        { path: "b.ts", violations: [{ ...violation, location, id: 2 }] }
      ])
      assert.isUndefined(source.files[1]?.violations?.[0].id)
      const item = Report.findings(encoded)[1]!
      assert.deepEqual<unknown>(Report.disputeFor(item, DisputeReason.make("Encoded value")), {
        path: "b.ts",
        trait: "example",
        location,
        reason: "Encoded value"
      })
    })
  )

  it.effect("numbers only completed, cacheable findings and skips confirmation when none qualify", () =>
    Effect.gen(function* () {
      const before = yield* snapshot
      const source = yield* report
      const dynamic = {
        ...before,
        traits: Array.map(before.traits, ({ file, trait }) => ({ file, trait: { ...trait, prelude: "Find callers." } }))
      }
      const root = yield* TempRepo.make({})
      const skipped = yield* After.run("confirm", dynamic, source).pipe(Effect.provide(TempRepo.layer(root)))
      assert.strictEqual(skipped.report, source)
      const mixed = yield* S.decodeUnknownEffect(Evaluation)({
        model: "openai/example",
        threshold,
        traits: before.traits,
        files: {
          "a.ts": {
            digest,
            traits: {
              example: {
                _tag: "Incomplete",
                reason: { _tag: "AllowanceExhausted" },
                partial: assessed.traits.example.assessment
              }
            }
          },
          "b.ts": assessed
        }
      })
      const findings = Report.fromEvaluation(mixed)
      assert.isDefined(findings)
      const { report: numbered } = Report.withFindingIds(findings, mixed)
      assert.deepEqual(
        Array.map(Report.findings(numbered), ({ violation }) => violation.id),
        [undefined, 1]
      )
    }).pipe(
      Effect.scoped,
      Effect.provideService(Agent.Agent, { run: () => Effect.die("Unexpected review") }),
      Effect.provide(afterServices)
    )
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
      const remaining = yield* After.run("fix", before, findings).pipe(
        Effect.provide(Agent.layer.pipe(Layer.provideMerge(workspace)))
      )
      const content = yield* fs.readFileString(`${root}/file.ts`)
      const prompt = yield* Review.toPrompt(Report.withFindingIds(findings, before).report, "fix")
      assert.isUndefined(remaining.report)
      assert.strictEqual(content, `before${prompt}`)
      const entries = yield* fs.readDirectory(root)
      assert.sameMembers(entries, [".git", "file.ts"])
    }).pipe(Effect.scoped, Effect.provide(afterServices))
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
      const version = yield* pipe(markdown, Digest.fromJson(S.String))
      const digest = yield* pipe("bad", Digest.fromJson(S.String))
      const snapshot = (applicability: number, adherence = 0.1) => ({
        path: "file.ts",
        traitPath: "traits/example.md",
        model: "openai/example",
        fileDigest: digest,
        traitDigest: version,
        assessment: { segments: [{ applicability, adherence }] }
      })
      const state = snapshot(1)
      const uncertainSubject = snapshot(0.5)
      const uncertainAssertion = snapshot(1, 0.49)
      // A clean edit stops matching, an unchanged file hits the cache, and a
      // changed match requires a fresh decision from the offline HTTP stub.
      const dispute = "Review complete.\n#1 is a false positive. Encoded value."
      const conflicting = "Review complete.\n#2 is a false positive. Encoded value."
      for (const [mode, editedContent, expected, evidence = "", inconclusive = false] of [
        ["fix", "bad", 0, "", true],
        ["confirm", "bad", 0, "", true],
        ["fix", "good", 0],
        ["fix", "bad", 1],
        ["fix", "still bad", 2],
        ["fix", "bad", 2, "malformed"],
        ["fix", "still bad", 2, dispute],
        ["fix", "bad", 0, dispute],
        ["confirm", "bad", 0, dispute],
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
        yield* TestDatabase.seed([
          inconclusive ? (mode === "fix" ? uncertainAssertion : uncertainSubject) : state
        ]).pipe(Effect.provide(saved))
        const chooseLine = evidence === dispute || evidence === conflicting
        const messages: Array<string> = []
        const output: Array<string> = []
        const run = (...flags: Array<string>) =>
          Command.runWith(evaluate, { version: "test" })([
            ...flags,
            "--allowance",
            "2m",
            "--dotenv",
            path.join(root, ".env")
          ]).pipe(
            Effect.provide(Cli.layer),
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
        assert.strictEqual(Array.some(messages, String.includes(" + unknown agent costs")), !inconclusive)
        if (inconclusive) {
          assert.strictEqual(result, 0)
          const expectedOutput = [
            "file.ts\n  inconclusive  example\n",
            "1 inconclusive finding.",
            "Definitions\n\nInconclusive  The model was unsure whether the trait applies\n              or whether the code satisfies it.\n"
          ]
          assert.deepEqual(output, expectedOutput)
          output.length = 0
          const defaultResult = yield* run()
          assert.strictEqual(defaultResult, 0)
          assert.deepEqual(output, expectedOutput)
          output.length = 0
          const verboseResult = yield* run(...flags, "--verbose")
          assert.strictEqual(verboseResult, 0)
          assert.include(Array.join(output, "\n"), "inconclusive  example")
          assert.lengthOf(Array.filter(output, String.includes("Definitions")), 1)
          assert.include(Array.join(output, "\n"), "Subject:")
          assert.include(Array.join(output, "\n"), "Assertion:")
          assert.include(Array.join(output, "\n"), mode === "fix" ? "review assertion" : "review subject")
          const edited = yield* fs.exists(path.join(root, "edits"))
          assert.isFalse(edited)
          assert.isFalse(Array.some(messages, String.includes("Checking 1 violation")))
          continue
        }
        if (mode === "fix") {
          const edits = yield* fs.readFileString(path.join(root, "edits"))
          assert.strictEqual(edits, "x")
          assert.lengthOf(
            Array.filter(output, String.includes("file.ts\n  violation  example")),
            expected === 1 ? 1 : 0
          )
          assert.isTrue(Array.some(messages, String.includes("Running fix agent for 1 violation across 1 file")))
          assert.isTrue(Array.some(messages, String.includes("Verifying fixes…")))
          assert.notInclude(output, "Verifying fixes…")
          if (expected === 1) {
            output.length = 0
            const verboseResult = yield* run(...flags, "--verbose", "--loop")
            assert.include(Array.join(messages, "\n"), "evaluation is unchanged")
            assert.strictEqual(verboseResult, 1)
            assert.lengthOf(Array.filter(output, String.includes("file.ts\n  violation  example")), 2)
          }
        } else {
          const source = yield* fs.readFileString(path.join(root, "file.ts"))
          const edited = yield* fs.exists(path.join(root, "edits"))
          assert.strictEqual(source, "bad")
          assert.isFalse(edited)
        }
        if (evidence.length > 0) assert.notInclude(Array.join([...output, ...messages], "\n"), evidence)
        assert.notInclude(Array.join(output, "\n"), "Encoded value")
        assert.strictEqual(result, expected)
        if (evidence === conflicting) {
          assert.lengthOf(Array.filter(messages, String.includes("Conflicting finding IDs in dispute evidence.")), 1)
          assert.isFalse(Array.some(messages, String.includes("Some checks could not be completed.")))
        }
        if (mode === "fix" && evidence === "malformed") {
          assert.isTrue(Array.some(messages, String.includes("Fixed: 0.")))
        }
        const stored = yield* TestDatabase.assessments.pipe(
          Effect.map((value) => JSON.stringify(value)),
          Effect.provide(saved)
        )
        const disputed = editedContent === "bad" && expected === 0
        assert.strictEqual(Array.some(output, String.includes("file.ts\n  disputed  example")), disputed)
        assert.strictEqual(Array.some(output, String.includes("Definitions")), disputed)
        assert.strictEqual(Array.some(output, String.includes("It no longer counts as a violation.")), disputed)
        assert.strictEqual(String.includes(stored, "Encoded value"), disputed)
        const summary = mode === "fix" ? "Fixed: 0. Disputed: 1." : "Reported: 1 · Disputed: 1 · Remaining: 0"
        assert.strictEqual(Array.some(messages, String.includes(summary)), disputed)
        if (mode === "confirm") {
          const previousCount = messages.length
          const next = yield* run()
          assert.notInclude(Array.join(Array.drop(messages, previousCount), "\n"), "unknown agent costs")
          assert.strictEqual(next, disputed ? 0 : 1)
          assert.include(stored, '"adherence":0.1')
        }
        if (disputed)
          assert.isTrue(Array.some(messages, String.includes("15 tokens · cost unavailable + unknown agent costs")))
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
        |  console.log(JSON.stringify([{ name: "example", assertion: "Avoid the literal bad.", reason: "Clarify literal matches." }]))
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
        const repeat = loop === "--loop" || loop === "--loop=2"
        const scores = sourceOnly ? [0, 0] : both ? [0, 0.5, finalScore] : [0.5, finalScore]
        if (longRun) scores.push(0, 0, 0, 0)
        if (repeat) scores.push(1)
        let requests = 0
        const messages: Array<string> = []
        const result = yield* Command.runWith(evaluate, { version: "test" })([
          ...(sourceOnly ? [] : ["--fix-inconclusives"]),
          ...(loop !== undefined ? [loop] : []),
          ...(both ? ["--fix-violations"] : []),
          ...(verbose ? ["--verbose"] : []),
          "--allowance",
          "2m",
          "--dotenv",
          path.join(root, ".env")
        ]).pipe(
          Effect.provide([
            Cli.layer,
            Registry.layer(() => {
              const score = scores[requests++]!
              return Response.json({
                answers: [
                  {
                    type: "choice",
                    name: "0:example",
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
        assert.lengthOf(Array.filter(messages, String.includes("inconclusive  example")), verbose ? 1 : 0)
        assert.lengthOf(
          Array.filter(messages, String.includes("violation  example")),
          (verbose ? 1 : 0) + (finalScore === 0 ? 1 : 0)
        )
        if (loop === "--loop=1") assert.include(transcript, "Fix pass limit reached (1)")
        if (repeat) {
          assert.include(transcript, loop === "--loop" ? "Fix pass 2…" : "Fix pass 2 of 2…")
          assert.include(transcript, "No violations remain.")
          assert.notInclude(transcript, "Run traits evaluate")
        } else if (finalScore === 0) {
          assert.include(transcript, "Refinement revealed 1 new violation. Run traits evaluate --fix-violations")
        } else {
          assert.include(transcript, "No findings remain.")
          assert.notInclude(transcript, "Run traits evaluate")
        }
        assert.include(Array.join(messages, "\n"), "Inconclusive findings resolved: 1")
        assert.strictEqual(calls, repeat ? "fix refine fix " : both ? "fix refine " : "refine ")
        assert.strictEqual(source, repeat ? "clean" : both ? "after fix 0" : "bad")
        const journal = yield* fs.readFileString(path.join(root, "traits.journal"))
        assert.include(journal, "Clarify literal matches.")
      }
    }).pipe(Effect.scoped, Effect.provide([NodeServices.layer, CryptoDigest.layerWebCrypto, DefaultSegmenter.layer]))

  it.effect("uses verified refinement results for the exit code and subsequent fix passes", runRefinementCases, 30_000)

  it.effect("rejects unrelated trait edits and missing revision reasons before verification", () =>
    Effect.gen(function* () {
      const findings = yield* S.decodeEffect(Report.Report)({
        files: [],
        guidance: {},
        inconclusive: {
          example: {
            range: threshold,
            segments: [{ path: "file.ts", reason: "applicability", applicability: 0.5, adherence: 1 }]
          }
        }
      })
      const original = "---\nname: example\npurpose: Example\nsubject: Files.\nassertion: Avoid bad.\n---\n"
      for (const reply of [
        '[{"name":"example","subject":"Source files."}]',
        '[{"name":"example","reason":"Change scope.","path":"other.ts"}]',
        '[{"name":"example","reason":"Change assertion.","assertion":"Different."}]'
      ]) {
        const root = yield* TempRepo.make({ "traits/example.md": original })
        const error = yield* Refinement.run(findings, false).pipe(
          Effect.provideService(Agent.Agent, {
            run: ({ permission, prompt }) => {
              assert.strictEqual(permission, "read")
              assert.include(prompt, '"reason":"applicability"')
              return Effect.succeed(reply)
            }
          }),
          Effect.provide(
            TraitsJournal.layerFromFs.pipe(Layer.provideMerge([TestDatabase.lockAt(root), TempRepo.layer(root)]))
          ),
          Effect.flip
        )
        assert.strictEqual(error._tag, "AgentError")
      }
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("verifies fixes after a failed request but stops on provider setup errors", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const before = yield* snapshot
      const findings = yield* report
      for (const [reason, tag, exitCode] of [
        [AiError.RateLimitError.make({ retryAfter: Duration.hours(1) }), "IncompleteEvaluation", 2],
        [AiError.ContentPolicyError.make({ description: "private input" }), "IncompleteEvaluation", 2],
        [AiError.QuotaExhaustedError.make({}), "DecisionModelError", 3]
      ] as const) {
        const messages: Array<string> = []
        const model = yield* DecisionModel.make({
          decide: () => AiError.make({ module: "Test", method: "decide", reason })
        })
        const failure = yield* After.run("fix", before, findings).pipe(
          Effect.provide([TempRepo.layer(root), TempAllowance.layer(1_000_000)]),
          Effect.provideService(DecisionModel.DecisionModel, model),
          Effect.provideService(Agent.Agent, { run: () => Effect.succeed("Evidence") }),
          Effect.provideService(Console.Console, { ...console, error: (message: string) => messages.push(message) }),
          Effect.flip
        )
        assert.strictEqual(failure._tag, tag)
        assert.strictEqual(Runtime.getErrorExitCode(failure), exitCode)
        if (reason._tag === "ContentPolicyError") {
          assert.strictEqual(
            CliError.getUserMessage(failure),
            "The provider rejected the request under its content policy."
          )
        }
        assert.strictEqual(Array.some(messages, String.includes("Fixed:")), tag === "IncompleteEvaluation")
      }
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("reports extraction failure when verification also fails", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "traits/broken.md": "invalid" })
      const before = yield* snapshot
      const findings = yield* report
      const messages: Array<string> = []
      const failure = yield* After.run("fix", before, findings).pipe(
        Effect.provide(TempRepo.layer(root)),
        Effect.provideService(Agent.Agent, { run: () => Effect.succeed("Evidence") }),
        Effect.provideService(Console.Console, { ...console, error: (message: string) => messages.push(message) }),
        Effect.flip
      )
      assert.strictEqual(failure._tag, "TraitResolutionError")
      assert.isTrue(Array.some(messages, String.includes("The decision model allowance was exhausted.")))
    }).pipe(Effect.scoped, Effect.provide(afterServices))
  )

  it.effect("skips incomplete-only runs and propagates agent failures", () => {
    const error = new Agent.AgentError({ message: "edit disabled" })
    return Effect.gen(function* () {
      const before = yield* snapshot
      const findings = yield* report
      const unfinished = yield* S.decodeEffect(Report.Report)({ files: [incomplete], guidance: {} })
      const fs = yield* FileSystem.FileSystem
      const root = yield* TempRepo.make({})
      const run = (input: Report.Report) => After.run("fix", before, input).pipe(Effect.provide(TempRepo.layer(root)))
      const skipped = yield* run(unfinished)
      assert.strictEqual(skipped.report, unfinished)
      const failure = yield* Effect.flip(run(findings))
      assert.strictEqual(failure, error)
      const entries = yield* fs.readDirectory(root)
      assert.deepEqual(entries, [".git"])
    }).pipe(
      Effect.scoped,
      Effect.provide(afterServices),
      Effect.provideService(Agent.Agent, {
        run: () => error
      })
    )
  })
})
