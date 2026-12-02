import { describe, expect, it } from "@effect/vitest"
import { Array, Duration, Effect, Fiber, Order, pipe, Record, Ref, Schema as S, String } from "effect"
import { DecisionModel } from "effect/ai"
import { TestClock, TestConsole } from "effect/testing"

import { StorageError } from "../StorageError.ts"
import { TraitSourceId } from "../TraitCollection/TraitSourceId.ts"
import * as DecisionCache from "../TraitRun/DecisionCache.ts"
import * as DecisionKey from "../TraitRun/DecisionKey.ts"
import * as QuestionId from "../TraitRun/QuestionId.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { TraitSelectionId, TraitSelectionNotFoundError } from "../TraitSelection/TraitSelections.ts"
import { answer, braces, half, name, readme, trait, workspace } from "./_memoryWorkspace.ts"

/** Lets work that does not wait on the clock, such as hashing what is asked about, run. */
const settle = TestClock.withLive(Effect.sleep("5 millis"))

/** Moves the clock on a second at a time, letting work run between, until the fiber is done, and returns what it gave. */
const joinPassingTime = Effect.fnUntraced(function* <A, E>(fiber: Fiber.Fiber<A, E>) {
  while (fiber.pollUnsafe() === undefined) {
    yield* TestClock.adjust("1 second")
    yield* settle
  }
  return yield* Fiber.join(fiber)
})

describe("run", () => {
  it.effect(
    "checks each file as a whole against the traits of the default selection, asserting only those that apply",
    () =>
      Effect.gen(function* () {
        const { layer, project, requests } = yield* workspace({
          files: { "src/a.ts": "if (x) y() // BAD", "src/b.ts": "if (x) { y() }", "README.md": "# Title" },
          own: [braces, readme],
          answer
        })
        const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
          Effect.provide(layer)
        )
        expect(report).toEqual({
          threshold: 0.5,
          traits: [name("always-brace"), name("concise-readme")],
          files: [
            {
              file: "src/a.ts",
              checks: [
                {
                  trait: name("always-brace"),
                  applies: { _tag: "Answered", probability: 0.9 },
                  holds: { _tag: "Answered", probability: 0.2 },
                  verdict: "Violated"
                },
                {
                  trait: name("concise-readme"),
                  applies: { _tag: "Answered", probability: 0.1 },
                  verdict: "NotApplicable"
                }
              ]
            },
            {
              file: "src/b.ts",
              checks: [
                {
                  trait: name("always-brace"),
                  applies: { _tag: "Answered", probability: 0.9 },
                  holds: { _tag: "Answered", probability: 0.8 },
                  verdict: "Holds"
                },
                {
                  trait: name("concise-readme"),
                  applies: { _tag: "Answered", probability: 0.1 },
                  verdict: "NotApplicable"
                }
              ]
            },
            {
              file: "README.md",
              checks: [
                {
                  trait: name("always-brace"),
                  applies: { _tag: "Answered", probability: 0.1 },
                  verdict: "NotApplicable"
                },
                {
                  trait: name("concise-readme"),
                  applies: { _tag: "Answered", probability: 0.9 },
                  holds: { _tag: "Answered", probability: 0.8 },
                  verdict: "Holds"
                }
              ]
            }
          ],
          skipped: [],
          // Two requests per file: one for the subjects, one for the assertions that apply.
          usage: { requests: 6, inputTokens: 60, outputTokens: 6, preludeTasks: 0, remembered: 0 }
        })
        const made = yield* requests
        const asserted = Array.filter(Array.flatten(made), ({ assertion }) => assertion !== undefined)
        expect(new Set(asserted)).toEqual(
          new Set([
            {
              assertion: "Every if body has braces.",
              context: "A single-line body still needs braces.",
              target: "if (x) y() // BAD"
            },
            {
              assertion: "Every if body has braces.",
              context: "A single-line body still needs braces.",
              target: "if (x) { y() }"
            },
            { assertion: "The README is short.", target: "# Title" }
          ])
        )
      })
  )

  it.effect(
    "skips files without text, applies a trait with no subject everywhere, and leaves out one with no assertion",
    () =>
      Effect.gen(function* () {
        const everywhere = trait({ name: "no-secrets", assertion: "The file holds no secrets." })
        const guidance = trait({ name: "guidance-only", subject: "TypeScript if statements." })
        const { layer, project, requests } = yield* workspace({
          files: { "a.ts": "if (x) { y() }", "logo.png": undefined, "empty.ts": "  \n" },
          own: [everywhere, guidance],
          answer
        })
        const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
          Effect.provide(layer)
        )
        expect(report.traits).toEqual([name("no-secrets")])
        expect(report.skipped).toEqual(["logo.png", "empty.ts"])
        expect(report.files).toEqual([
          {
            file: "a.ts",
            checks: [{ trait: name("no-secrets"), holds: { _tag: "Answered", probability: 0.8 }, verdict: "Holds" }]
          }
        ])
        const made = yield* requests
        expect(made).toEqual([[{ assertion: "The file holds no secrets.", target: "if (x) { y() }" }]])
      })
  )

  it.effect("runs the traits the selections refer to, each once, from the workspace and from sources", () =>
    Effect.gen(function* () {
      const sourced = trait({
        name: "always-brace",
        subject: "TypeScript if statements.",
        assertion: "Sourced assertion."
      })
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "if (x) { y() }" },
        own: [braces, readme],
        sourced: { effect: [sourced] },
        selections: { ci: ["always-brace", "effect/always-brace"], docs: ["concise-readme", "always-brace"] },
        answer
      })
      const ids = [TraitSelectionId.make("ci"), TraitSelectionId.make("docs")]
      const report = yield* TraitRun.run({ files: project, selections: ids, threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(report.traits).toEqual([
        name("always-brace"),
        { source: TraitSourceId.make("effect"), ...name("always-brace") },
        name("concise-readme")
      ])
      const made = yield* requests
      const asserted = Array.filter(Array.flatten(made), ({ assertion }) => assertion !== undefined)
      expect(Array.map(asserted, ({ assertion }) => assertion)).toEqual([
        "Every if body has braces.",
        "Sourced assertion."
      ])

      const missing = TraitSelectionId.make("nightly")
      const error = yield* Effect.flip(
        TraitRun.run({ files: project, selections: [missing], threshold: half }).pipe(Effect.provide(layer))
      )
      expect(error).toEqual(TraitSelectionNotFoundError.make({ traitSelectionId: missing }))
    })
  )

  it.effect("runs the selection with the ID default when none is named, and fails when there is none", () =>
    Effect.gen(function* () {
      const files = { "a.ts": "if (x) { y() }" }
      const declared = yield* workspace({
        files,
        own: [braces, readme],
        selections: { ci: ["always-brace", "concise-readme"], default: ["concise-readme"] },
        answer
      })
      const report = yield* TraitRun.run({ files: declared.project, selections: [], threshold: half }).pipe(
        Effect.provide(declared.layer)
      )
      expect(report.traits).toEqual([name("concise-readme")])

      const undeclared = yield* workspace({
        files,
        own: [braces, readme],
        selections: { ci: ["always-brace"] },
        answer
      })
      const error = yield* Effect.flip(
        TraitRun.run({ files: undeclared.project, selections: [], threshold: half }).pipe(
          Effect.provide(undeclared.layer)
        )
      )
      expect(error).toEqual(TraitSelectionNotFoundError.make({ traitSelectionId: TraitSelectionId.make("default") }))
      const made = yield* undeclared.requests
      expect(made).toEqual([])
    })
  )

  it.effect("asks about at most fifty traits in one request", () =>
    Effect.gen(function* () {
      const many = Array.makeBy(120, (index) =>
        trait({
          name: `trait-${index}`,
          subject: `TypeScript if statements, ${index}.`,
          assertion: `Assertion ${index}.`
        })
      )
      const { layer, project, requests } = yield* workspace({ files: { "a.ts": "if (x) { y() }" }, own: many, answer })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(Array.map(report.files[0]?.checks ?? [], (check) => check.trait.name)).toEqual(
        Array.map(many, ({ name }) => name)
      )
      expect(TraitRun.tally(report)).toEqual({ NotApplicable: 0, Holds: 120, Violated: 0, NotAssessed: 0 })
      const made = yield* requests
      const sizes = (kind: "subject" | "assertion") =>
        pipe(
          made,
          Array.filter((questions) => questions[0]?.[kind] !== undefined),
          Array.map((questions) => questions.length),
          Array.sort((a: number, b: number) => (a < b ? 1 : a > b ? -1 : 0))
        )
      expect(sizes("subject")).toEqual([50, 50, 20])
      expect(sizes("assertion")).toEqual([50, 50, 20])
    })
  )

  it.effect("asks a subject that several traits share once", () =>
    Effect.gen(function* () {
      const shared = Array.makeBy(3, (index) =>
        trait({ name: `trait-${index}`, subject: "TypeScript if statements.", assertion: `Assertion ${index}.` })
      )
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "if (x) { y() }" },
        own: shared,
        answer
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(TraitRun.tally(report)).toEqual({ NotApplicable: 0, Holds: 3, Violated: 0, NotAssessed: 0 })
      const made = yield* requests
      expect(Array.map(made, (questions) => questions.length)).toEqual([1, 3])
    })
  )

  it.effect("records what the model leaves unanswered, and a request that fails, without losing the rest", () =>
    Effect.gen(function* () {
      const { layer, project } = yield* workspace({
        files: { "a.ts": "if (x) { y() }", "b.ts": "if (x) { DOWN }" },
        own: [braces, readme],
        answer: (question) => (question.subject === "README files." ? undefined : answer(question)),
        fails: Array.some(({ assertion, target }) => assertion !== undefined && pipe(target, String.includes("DOWN")))
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      const verdicts = Array.map(report.files, ({ checks, file }) => [
        file,
        Array.map(checks, ({ verdict }) => verdict)
      ])
      expect(verdicts).toEqual([
        ["a.ts", ["Holds", "NotAssessed"]],
        ["b.ts", ["NotAssessed", "NotAssessed"]]
      ])
      expect(report.files[0]?.checks[1]).toMatchObject({ applies: { _tag: "Unanswered", reason: "Missing" } })
      expect(report.files[1]?.checks[0]).toMatchObject({ holds: { _tag: "Unanswered", reason: "Failed" } })
      expect(TraitRun.tally(report)).toEqual({ NotApplicable: 0, Holds: 1, Violated: 0, NotAssessed: 3 })
    })
  )

  it.effect("asks again, after a wait, a request the provider turns away for being asked too often", () =>
    Effect.gen(function* () {
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "if (x) { y() }" },
        own: [braces],
        answer,
        rateLimited: { times: 3 }
      })
      const running = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer),
        Effect.forkChild
      )
      const report = yield* joinPassingTime(running)
      expect(TraitRun.tally(report)).toEqual({ NotApplicable: 0, Holds: 1, Violated: 0, NotAssessed: 0 })
      // The subject request is turned away three times, then the subject and the assertion are asked.
      expect((yield* requests).length).toBe(5)
    })
  )

  it.effect("waits as long as the provider says before asking again", () =>
    Effect.gen(function* () {
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "if (x) { y() }" },
        own: [braces],
        answer,
        rateLimited: { times: 1, retryAfter: Duration.seconds(30) }
      })
      const running = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer),
        Effect.forkChild
      )
      while ((yield* requests).length === 0) {
        yield* settle
      }
      yield* TestClock.adjust("29 seconds")
      yield* settle
      expect((yield* requests).length).toBe(1)
      yield* TestClock.adjust("1 second")
      const report = yield* Fiber.join(running)
      expect(TraitRun.tally(report)).toEqual({ NotApplicable: 0, Holds: 1, Violated: 0, NotAssessed: 0 })
    })
  )

  it.effect("leaves the questions unanswered when the provider keeps turning the request away", () =>
    Effect.gen(function* () {
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "if (x) { y() }" },
        own: [braces],
        answer,
        rateLimited: { times: 100 }
      })
      const running = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer),
        Effect.forkChild
      )
      const report = yield* joinPassingTime(running)
      expect(report.files[0]?.checks[0]).toMatchObject({ applies: { _tag: "Unanswered", reason: "Failed" } })
      // Asked once, then six times again.
      expect((yield* requests).length).toBe(7)
    })
  )

  it.effect.each([
    [0.5, "Holds"],
    [0.49, "Violated"]
  ] as const)(
    "counts a probability of %d against a threshold of 0.5 as %s, and applies a trait at the threshold",
    ([probability, verdict]) =>
      Effect.gen(function* () {
        const { layer, project } = yield* workspace({
          files: { "a.ts": "if (x) { y() }" },
          own: [braces],
          answer: ({ subject }) => (subject === undefined ? probability : 0.5)
        })
        const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
          Effect.provide(layer)
        )
        expect(report.files[0]?.checks[0]?.verdict).toBe(verdict)
      })
  )

  it.effect("checks each segment of a divided file on its own, and never the file as a whole", () =>
    Effect.gen(function* () {
      const text = "import x from 'x'\nif (a) b() // BAD\nif (c) { d() }\n"
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": text },
        own: [braces, readme],
        answer
      })
      const segmentation = Effect.succeed(() => [
        { start: 0, end: 17 },
        { start: 18, end: 35 },
        { start: 36, end: 50 }
      ])
      const report = yield* TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      const applies = { _tag: "Answered", probability: 0.9 }
      expect(report.files[0]?.checks).toEqual([
        {
          trait: name("always-brace"),
          lines: { start: 1, end: 1 },
          applies: { _tag: "Answered", probability: 0.1 },
          verdict: "NotApplicable"
        },
        {
          trait: name("always-brace"),
          lines: { start: 2, end: 2 },
          applies,
          holds: { _tag: "Answered", probability: 0.2 },
          verdict: "Violated"
        },
        {
          trait: name("always-brace"),
          lines: { start: 3, end: 3 },
          applies,
          holds: { _tag: "Answered", probability: 0.8 },
          verdict: "Holds"
        },
        ...Array.map([1, 2, 3], (line) => ({
          trait: name("concise-readme"),
          lines: { start: line, end: line },
          applies: { _tag: "Answered", probability: 0.1 },
          verdict: "NotApplicable"
        }))
      ])
      const made = yield* requests
      const asked = (subject: string) =>
        pipe(
          Array.flatten(made),
          Array.filter((question) => question.subject === subject),
          Array.map(({ target }) => target)
        )
      const segments = ["import x from 'x'", "if (a) b() // BAD", "if (c) { d() }"]
      expect(asked("README files.")).toEqual(segments)
      expect(asked("TypeScript if statements.")).toEqual(segments)
      const encoded = yield* S.encodeEffect(TraitRun.Report)(report)
      expect(TraitRun.format(encoded)).toContain("  violated      always-brace, line 2 (0.20)")
    })
  )

  it.effect.each([
    ["a single segment", (text: string) => [{ start: 0, end: text.length }]],
    [
      "ranges that reach past its text",
      (text: string) => [
        { start: 0, end: 4 },
        { start: 4, end: text.length + 9 }
      ]
    ],
    [
      "an empty range",
      () => [
        { start: 0, end: 4 },
        { start: 4, end: 4 }
      ]
    ]
  ] as const)("checks a file whole when it is divided into %s", ([, segment]) =>
    Effect.gen(function* () {
      const { layer, project } = yield* workspace({
        files: { "a.ts": "if (x) { y() }" },
        own: [braces],
        answer
      })
      const segmentation = Effect.succeed((_: string, text: string) => segment(text))
      const report = yield* TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(report.files[0]?.checks).toEqual([
        {
          trait: name("always-brace"),
          applies: { _tag: "Answered", probability: 0.9 },
          holds: { _tag: "Answered", probability: 0.8 },
          verdict: "Holds"
        }
      ])
    })
  )

  it.effect("leaves a trait out of a file its match patterns leave out, without asking the model", () =>
    Effect.gen(function* () {
      const scripts = trait({
        name: "always-brace",
        subject: "TypeScript if statements.",
        match: "**/*.{ts,tsx}",
        assertion: "Every if body has braces."
      })
      const { layer, project, requests } = yield* workspace({
        files: { "src/a.ts": "if (x) { y() }", "notes.md": "Write if (x) y() in prose.", "b.tsx": "if (x) { y() }" },
        own: [scripts, readme],
        answer
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      const checked = Array.map(report.files, ({ checks, file }) => [
        file,
        Array.map(checks, (check) => check.trait.name)
      ])
      expect(checked).toEqual([
        ["src/a.ts", ["always-brace", "concise-readme"]],
        ["notes.md", ["concise-readme"]],
        ["b.tsx", ["always-brace", "concise-readme"]]
      ])
      const made = yield* requests
      const asked = pipe(
        Array.flatten(made),
        Array.filter(({ subject }) => subject === "TypeScript if statements."),
        Array.map(({ target }) => target)
      )
      expect(asked).toEqual(["if (x) { y() }", "if (x) { y() }"])
    })
  )

  it.effect("checks a trait against a file that any one of its match patterns lets through", () =>
    Effect.gen(function* () {
      const scripts = trait({
        name: "always-brace",
        subject: "TypeScript if statements.",
        match: ["src/**/*.ts", "*.tsx"],
        assertion: "Every if body has braces."
      })
      const { layer, project } = yield* workspace({
        files: { "src/a.ts": "if (x) { y() }", "a.ts": "if (x) { y() }", "b.tsx": "if (x) { y() }" },
        own: [scripts],
        answer
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(Array.map(report.files, ({ checks, file }) => [file, checks.length])).toEqual([
        ["src/a.ts", 1],
        ["a.ts", 0],
        ["b.tsx", 1]
      ])
    })
  )

  it.effect("takes the answers it was given before from the store, and asks only about what has changed", () =>
    Effect.gen(function* () {
      const files: Record<string, string> = { "a.ts": "if (x) { y() }", "b.ts": "if (x) y() // BAD" }
      const { layer, project, requests } = yield* workspace({ files, own: [braces, readme], answer })
      const run = TraitRun.run({ files: project, selections: [], threshold: half }).pipe(Effect.provide(layer))

      const first = yield* run
      expect(first.usage).toEqual({ requests: 4, inputTokens: 40, outputTokens: 4, preludeTasks: 0, remembered: 0 })
      const again = yield* run
      expect(again.files).toEqual(first.files)
      // Two subjects and one assertion for each of the two files.
      expect(again.usage).toEqual({ requests: 0, inputTokens: 0, outputTokens: 0, preludeTasks: 0, remembered: 6 })
      const afterTwo = yield* requests
      expect(afterTwo).toHaveLength(4)

      files["b.ts"] = "if (x) { y() } // fixed"
      const changed = yield* run
      expect(changed.usage).toEqual({ requests: 2, inputTokens: 20, outputTokens: 2, preludeTasks: 0, remembered: 3 })
      expect(TraitRun.tally(changed)).toEqual({ NotApplicable: 2, Holds: 2, Violated: 0, NotAssessed: 0 })
      const afterThree = yield* requests
      expect(Array.map(Array.flatten(Array.drop(afterThree, 4)), ({ target }) => target)).toEqual([
        "if (x) { y() } // fixed",
        "if (x) { y() } // fixed",
        "if (x) { y() } // fixed"
      ])
    })
  )

  it.effect("asks again about what the model did not answer, since only answers are remembered", () =>
    Effect.gen(function* () {
      let down = true
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "if (x) { y() }" },
        own: [braces],
        answer,
        fails: () => down
      })
      const run = TraitRun.run({ files: project, selections: [], threshold: half }).pipe(Effect.provide(layer))
      const failed = yield* run
      expect(TraitRun.tally(failed)).toEqual({ NotApplicable: 0, Holds: 0, Violated: 0, NotAssessed: 1 })
      down = false
      const recovered = yield* run
      expect(TraitRun.tally(recovered)).toEqual({ NotApplicable: 0, Holds: 1, Violated: 0, NotAssessed: 0 })
      expect(recovered.usage.remembered).toBe(0)
      const made = yield* requests
      expect(made).toHaveLength(3)
    })
  )

  it.effect("asks about segments that hold the same text once, and gives each of them the checks", () =>
    Effect.gen(function* () {
      const { layer, project, requests } = yield* workspace({
        files: { "a.ts": "if (x) y() // BAD\n\nif (x) y() // BAD\n" },
        own: [braces],
        answer
      })
      const segmentation = Effect.succeed(() => [
        { start: 0, end: 17 },
        { start: 19, end: 36 }
      ])
      const run = TraitRun.run({ files: project, segmentation, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      const report = yield* run
      expect(report.files[0]?.checks).toEqual(
        Array.map([1, 3], (line) => ({
          trait: name("always-brace"),
          lines: { start: line, end: line },
          applies: { _tag: "Answered", probability: 0.9 },
          holds: { _tag: "Answered", probability: 0.2 },
          verdict: "Violated"
        }))
      )
      // The subject and the assertion are each asked about once, and neither answer is one remembered from before.
      expect(report.usage).toEqual({ requests: 2, inputTokens: 20, outputTokens: 2, preludeTasks: 0, remembered: 0 })
      const made = yield* requests
      expect(made).toHaveLength(2)
      const again = yield* run
      expect(again.usage).toMatchObject({ requests: 0, remembered: 2 })
    })
  )

  it.effect("remembers each answer by what the model was handed: its state, and the question itself", () =>
    Effect.gen(function* () {
      const { layer, project } = yield* workspace({
        files: { "a.ts": "if (x) { y() }" },
        own: [braces, readme, trait({ name: "no-secrets", assertion: "The file holds no secrets." })],
        answer
      })
      const handed = yield* Ref.make<ReadonlyArray<DecisionModel.ProviderOptions>>([])
      const model = yield* DecisionModel.make({
        decide: Effect.fnUntraced(function* (request) {
          yield* Ref.update(handed, Array.append(request))
          return {
            answers: Record.map(request.decisions, () => ({ _tag: "Probability" as const, probability: 0.9 })),
            usage: { inputTokens: 1, outputTokens: 0 }
          }
        })
      })
      yield* Effect.gen(function* () {
        yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
          Effect.provideService(DecisionModel.DecisionModel, model)
        )
        const { recall } = yield* DecisionCache.DecisionCache
        const requests = yield* Ref.get(handed)
        // Two subjects, and then the assertions of all three traits, since every subject is found.
        expect(Array.map(requests, (request) => Record.size(request.decisions))).toEqual([2, 3])
        yield* Effect.forEach(
          requests,
          Effect.fnUntraced(function* (request) {
            const key = yield* DecisionKey.fromJson(request.state)
            const remembered = yield* recall(key)
            const ids = yield* Effect.forEach(
              Record.values(request.decisions),
              // Only the decision is passed on, since decoding takes options where the traversal gives an index.
              (decision) =>
                pipe(
                  decision,
                  S.decodeUnknownEffect(S.Struct({ instructions: S.Json, criteria: S.Json })),
                  Effect.flatMap(QuestionId.fromQuestion)
                ),
              { concurrency: 1 }
            )
            expect(Array.sort(Record.keys(remembered), Order.String)).toEqual(Array.sort(ids, Order.String))
          }),
          { concurrency: 1 }
        )
      }).pipe(Effect.provide(layer))
    })
  )

  it.effect("carries on, and says so, when what is remembered cannot be read or added to", () =>
    Effect.gen(function* () {
      const { layer, project } = yield* workspace({ files: { "a.ts": "if (x) { y() }" }, own: [braces], answer })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provideService(DecisionCache.DecisionCache, {
          recall: (key) => StorageError.make({ location: key, reason: { _tag: "Unreadable" } }),
          remember: (key) => StorageError.make({ location: key, reason: { _tag: "Unwritable" } })
        }),
        Effect.provide(layer)
      )
      expect(TraitRun.tally(report)).toEqual({ NotApplicable: 0, Holds: 1, Violated: 0, NotAssessed: 0 })
      expect(report.usage).toMatchObject({ requests: 2, remembered: 0 })
      const logged = yield* TestConsole.logLines
      expect(logged).toContain("What the model answered before could not be read, so it is asked again.")
      expect(logged).toContain("What the model answered could not be kept, so it is asked again next time.")
    })
  )

  it.effect("looks nothing up when no trait applies to what is checked", () =>
    Effect.gen(function* () {
      const { layer, project } = yield* workspace({ files: { "README.md": "# Title" }, own: [braces], answer })
      const recalled = yield* Ref.make<ReadonlyArray<string>>([])
      yield* Effect.gen(function* () {
        const { recall, remember } = yield* DecisionCache.DecisionCache
        yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
          Effect.provideService(DecisionCache.DecisionCache, {
            recall: (key) => Effect.andThen(Ref.update(recalled, Array.append<string>(key)), recall(key)),
            remember
          })
        )
      }).pipe(Effect.provide(layer))
      // The subject is asked about, and its not being found leaves no assertion to ask about.
      const keys = yield* Ref.get(recalled)
      expect(keys).toHaveLength(1)
    })
  )

  it.effect("prints only what needs attention, then the totals", () =>
    Effect.gen(function* () {
      const { layer, project } = yield* workspace({
        files: { "src/a.ts": "if (x) y() // BAD", "src/b.ts": "if (x) { y() }", "logo.png": undefined },
        own: [braces, readme],
        answer: (question) => (question.subject === "README files." ? undefined : answer(question))
      })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      const encoded = yield* S.encodeEffect(TraitRun.Report)(report)
      expect(TraitRun.format(encoded)).toBe(
        pipe(
          `
          |src/a.ts
          |  violated      always-brace (0.20)
          |  not assessed  concise-readme: Missing, The model gave no answer.
          |
          |src/b.ts
          |  not assessed  concise-readme: Missing, The model gave no answer.
          |
          |Files checked: 2, against 2 traits at a threshold of 0.5.
          |Checks: 1 violated, 2 not assessed, 1 held, 0 did not apply.
          |Files skipped for holding no text: 1.
          |Requests: 4. Tokens: 40 in, 4 out. Answers remembered from earlier runs: 0.
          `,
          String.stripMargin,
          String.trim
        )
      )
    })
  )

  describe("with a budget", () => {
    const files = { "a.ts": "if (x) { y() }", "b.ts": "if (x) y() // BAD", "README.md": "# Title" }

    it.effect("asks nothing more once the run has cost its budget, leaving the rest unasked for a later run", () =>
      Effect.gen(function* () {
        const { layer, project, requests } = yield* workspace({ files, own: [braces], answer, cost: 0.25 })
        const options = { files: project, selections: [], threshold: half }

        // The cost is only added up as requests are answered, so what is asked is what it takes to reach the budget.
        const some = yield* TraitRun.run({ ...options, stopAfter: { dollars: 0.3 } }).pipe(Effect.provide(layer))
        expect(some.usage).toMatchObject({ requests: 2, cost: 0.5 })
        expect(TraitRun.tally(some).NotAssessed).toBeGreaterThan(0)
        const unasked = pipe(
          some.files,
          Array.flatMap(({ checks }) => checks),
          Array.flatMap(({ applies, holds }) => {
            const last = holds ?? applies
            return last?._tag === "Unanswered" ? [last] : []
          })
        )
        expect(unasked[0]).toEqual({
          _tag: "Unanswered",
          reason: "OverBudget",
          description: "It was not asked: the run had cost $0.5 by then, which reached the $0.3 it was to stop after."
        })
        const encoded = yield* S.encodeEffect(TraitRun.Report)(some)
        expect(TraitRun.format(encoded)).toContain("Checks not asked, the run having reached its budget")
        expect((yield* requests).length).toBe(2)

        // A run with no budget carries on from what was kept.
        const all = yield* TraitRun.run(options).pipe(Effect.provide(layer))
        expect(TraitRun.tally(all)).toEqual({ NotApplicable: 1, Holds: 1, Violated: 1, NotAssessed: 0 })
        expect(all.usage.requests + some.usage.requests).toBe(5)
      })
    )

    it.effect("adds up what the provider says its requests cost, and stops asking when it reports none", () =>
      Effect.gen(function* () {
        const priced = yield* workspace({ files, own: [braces], answer, cost: 0.25 })
        const options = { files: priced.project, selections: [], threshold: half }
        const report = yield* TraitRun.run({ ...options, stopAfter: { dollars: 100 } }).pipe(
          Effect.provide(priced.layer)
        )
        expect(report.usage).toMatchObject({ requests: 5, cost: 1.25 })
        const encoded = yield* S.encodeEffect(TraitRun.Report)(report)
        expect(TraitRun.format(encoded)).toContain("Requests: 5. Tokens: 50 in, 5 out. Cost: $1.25. Answers remembered")

        // A provider that reports no cost gives a budget nothing to go by, so the run stops asking.
        const unpriced = yield* workspace({ files, own: [braces], answer })
        const blind = yield* TraitRun.run({ ...options, files: unpriced.project, stopAfter: { dollars: 100 } }).pipe(
          Effect.provide(unpriced.layer)
        )
        expect(blind.usage.cost).toBeUndefined()
        expect(blind.usage.requests).toBeLessThan(5)
        const unasked = pipe(
          blind.files,
          Array.flatMap(({ checks }) => checks),
          Array.flatMap(({ applies, holds }) => {
            const last = holds ?? applies
            return last?._tag === "Unanswered" ? [last.description] : []
          })
        )
        expect(unasked).toContain(
          "It was not asked: what the run had done reported no cost for the $100 to stop after to go by."
        )
      })
    )
  })
})

describe("summarize", () => {
  it.effect(
    "lists only the checks that need attention, while counting every check, so the text matches a full run",
    () =>
      Effect.gen(function* () {
        // Many segments against many traits, few of which apply, as in a large workspace.
        const statements = Array.map(Array.range(1, 40), (index) => `const v${index} = ${index}`)
        const text = Array.join([...statements, "if (a) b() // BAD", "if (a) b() // BAD", "if (c) d() // ASK"], "\n")
        const others = Array.map(Array.range(1, 30), (index) =>
          trait({ name: `other-${index}`, subject: `README files ${index}.`, assertion: "The README is short." })
        )
        // Each run has a workspace of its own, so neither recalls what the other was answered.
        const setup = workspace({
          files: { "a.ts": text },
          own: [braces, ...others],
          answer: (question) =>
            question.assertion !== undefined && pipe(question.target, String.includes("ASK"))
              ? undefined
              : answer(question)
        })
        const segmentation = Effect.succeed((_: string, text: string) =>
          pipe(
            String.split(text, "\n"),
            Array.reduce(
              { start: 0, ranges: Array.empty<{ readonly start: number; readonly end: number }>() },
              ({ ranges, start }, line) => ({
                start: start + line.length + 1,
                ranges: Array.append(ranges, { start, end: start + line.length })
              })
            ),
            ({ ranges }) => ranges
          )
        )
        const options = { segmentation, selections: [], threshold: half }
        const fresh = yield* setup
        const full = yield* TraitRun.run({ ...options, files: fresh.project }).pipe(Effect.provide(fresh.layer))
        const other = yield* setup
        const { report, totals } = yield* TraitRun.summarize({ ...options, files: other.project }).pipe(
          Effect.provide(other.layer)
        )

        const listed = Array.flatMap(report.files, ({ checks }) => checks)
        expect(Array.map(listed, ({ lines, verdict }) => [verdict, lines?.start])).toEqual([
          ["Violated", 41],
          ["Violated", 42],
          ["NotAssessed", 43]
        ])
        expect(totals.verdicts).toEqual(TraitRun.tally(full))
        expect(totals.verdicts.NotApplicable).toBe(43 * 30 + 40)
        const encoded = yield* S.encodeEffect(TraitRun.Report)(report)
        const encodedFull = yield* S.encodeEffect(TraitRun.Report)(full)
        expect(TraitRun.formatWith(encoded, totals)).toBe(TraitRun.format(encodedFull))
      })
  )
})
