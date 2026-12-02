import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, pipe, Ref, Schema as S, String } from "effect"

import * as Input from "../Input/Input.ts"
import { TraitPrelude } from "../Trait/TraitPrelude.ts"
import * as Prelude from "../TraitRun/Prelude.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { half, name, trait, workspace } from "./_memoryWorkspace.ts"

const root = new URL("file:///workspace/")

const preludeOf = (encoded: unknown) => S.decodeUnknownEffect(TraitPrelude)(encoded)

/** An agent that reports which steps it was given and what it was shown, and records each task it carries out. */
const recordingAgent = Effect.gen(function* () {
  const tasks = yield* Ref.make<ReadonlyArray<Prelude.PreludeTask>>([])
  const agent: Prelude.PreludeAgentService = {
    carryOut: (task) =>
      Ref.update(tasks, Array.append(task)).pipe(Effect.as({ found: `did ${Array.join(task.steps, "; ")}` }))
  }
  return { agent, tasks: Ref.get(tasks) }
})

const unused = trait({ name: "unused-exports", subject: "TypeScript modules.", assertion: "Every export is used." })

it.effect("carries out steps in order, all as one task", () =>
  Effect.gen(function* () {
    const prelude = yield* preludeOf(["find the exports", "list them", "summarize"])
    const { agent, tasks } = yield* recordingAgent
    const findings = yield* Prelude.carryOut({ trait: unused, prelude, file: "src/a.ts" }).pipe(
      Effect.provideService(Prelude.PreludeAgent, agent)
    )
    expect(findings.found).toBe("did find the exports; list them; summarize")
    expect((yield* tasks).length).toBe(1)
  })
)

it.effect(
  "checks a trait with a prelude against what the prelude found, and leaves it not assessed without an agent",
  () =>
    Effect.gen(function* () {
      const prelude = yield* preludeOf(["search the rest of the project for callers of each export"])
      const traits = [{ reference: name("unused-exports"), trait: trait({ ...unused, prelude }) }]
      const { layer, requests } = yield* workspace({
        files: {},
        own: [],
        answer: (question) =>
          question.subject !== undefined
            ? 0.9
            : question.prelude !== undefined && pipe(question.prelude, String.includes("no callers"))
              ? 0.1
              : 0.9
      })
      const input = yield* Input.select(
        "after",
        { uri: new URL("src/a.ts", root), text: "export const a = 1\n" },
        { start: 0, end: 19 }
      )

      const unprepared = yield* TraitRun.checkInput({ traits, input, root, threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(unprepared.checks).toMatchObject([
        { verdict: "NotAssessed", holds: { _tag: "Unanswered", reason: "Failed" } }
      ])

      const agent: Prelude.PreludeAgentService = {
        carryOut: (task) => Effect.succeed({ found: `${task.file}: a has no callers` })
      }
      const prepared = yield* TraitRun.checkInput({ traits, input, root, threshold: half }).pipe(
        Effect.provide(layer),
        Effect.provideService(Prelude.PreludeAgent, agent)
      )
      expect(prepared.checks).toMatchObject([{ verdict: "Violated" }])
      const requested = yield* requests
      const asked = Array.flatten(requested)
      expect(Array.filter(asked, ({ prelude }) => prelude !== undefined)).toMatchObject([
        {
          assertion: "Every export is used.",
          prelude: JSON.stringify({ found: "src/a.ts: a has no callers" })
        }
      ])
    })
)

it.effect("leaves a trait not assessed when the agent says what it found cannot settle the check", () =>
  Effect.gen(function* () {
    const prelude = yield* preludeOf(["count the rows the migration would change on staging"])
    const agent: Prelude.PreludeAgentService = {
      carryOut: () =>
        Effect.succeed({ found: `${Prelude.cannotCheck} staging has no rows for the migration to change.` })
    }
    const error = yield* Effect.flip(
      Prelude.carryOut({ trait: unused, prelude, file: "migrations/a.py" }).pipe(
        Effect.provideService(Prelude.PreludeAgent, agent)
      )
    )
    expect(error.reason).toBe("staging has no rows for the migration to change.")
  })
)

it.effect("checks a trait with a prelude against the whole file once, however the file is divided", () =>
  Effect.gen(function* () {
    const prelude = yield* preludeOf(["search the rest of the project for callers of each export"])
    const { layer, project } = yield* workspace({
      files: { "src/a.ts": "export const a = 1\nexport const b = 2\n" },
      own: [trait({ ...unused, prelude })],
      answer: () => 0.9
    })
    const { agent, tasks } = yield* recordingAgent
    const report = yield* TraitRun.run({
      files: project,
      segmentation: Effect.succeed((_, text) => [
        { start: 0, end: 18 },
        { start: 19, end: text.length }
      ]),
      selections: [],
      threshold: half
    }).pipe(Effect.provide(layer), Effect.provideService(Prelude.PreludeAgent, agent))
    const given = yield* tasks
    expect(given.length).toBe(1)
    expect(report.files[0]?.checks).toMatchObject([{ verdict: "Holds" }])
    expect(report.files[0]?.checks[0]?.lines).toBeUndefined()
  })
)

it.effect("carries out a prelude again only when what it is checked against or the trait has changed", () =>
  Effect.gen(function* () {
    const prelude = yield* preludeOf(["search the rest of the project for callers of each export"])
    const { layer } = yield* workspace({ files: {}, own: [], answer: () => 0.9 })
    const { agent, tasks } = yield* recordingAgent
    const checkOnce = Effect.fnUntraced(function* (text: string, checked = trait({ ...unused, prelude })) {
      const input = yield* Input.select(
        "after",
        { uri: new URL("src/a.ts", root), text },
        { start: 0, end: text.length }
      )
      return yield* TraitRun.checkInput({
        traits: [{ reference: name("unused-exports"), trait: checked }],
        input,
        root,
        threshold: half
      }).pipe(Effect.provide(layer), Effect.provideService(Prelude.PreludeAgent, agent))
    })
    const first = yield* checkOnce("export const a = 1\n")
    expect(first.usage).toMatchObject({ preludeTasks: 1, remembered: 0 })
    // What the prelude finds would differ from one time to the next, so the answer is remembered by the text alone.
    const again = yield* checkOnce("export const a = 1\n")
    expect(again.usage).toMatchObject({ requests: 0, preludeTasks: 0, remembered: 2 })
    expect(again.checks).toMatchObject([{ verdict: "Holds" }])
    const changedText = yield* checkOnce("export const a = 2\n")
    expect(changedText.usage).toMatchObject({ preludeTasks: 1, remembered: 0 })
    const otherPrelude = yield* preludeOf(["search the tests for callers of each export"])
    const changedPrelude = yield* checkOnce("export const a = 2\n", trait({ ...unused, prelude: otherPrelude }))
    expect(changedPrelude.usage).toMatchObject({ preludeTasks: 1, remembered: 1 })
    expect((yield* tasks).length).toBe(3)
  })
)

it.effect("counts what the agent reports a task cost, and gives it nothing once the run's budget is reached", () =>
  Effect.gen(function* () {
    const prelude = yield* preludeOf(["search the rest of the project for callers of each export"])
    const { layer, project } = yield* workspace({
      files: { "src/a.ts": "export const a = 1\n" },
      own: [
        trait({ ...unused, prelude }),
        trait({ ...unused, name: "documented-exports", assertion: "Every export is documented.", prelude })
      ],
      answer: () => 0.9,
      cost: 0.25
    })
    const { agent: recording, tasks } = yield* recordingAgent
    const agent: Prelude.PreludeAgentService = {
      carryOut: (task) =>
        Effect.map(recording.carryOut(task), (reply) => ({ ...reply, cost: { dollars: 2, basis: "reported" } }))
    }
    const report = yield* TraitRun.run({
      files: project,
      selections: [],
      threshold: half,
      stopAfter: { total: 1 }
    }).pipe(Effect.provide(layer), Effect.provideService(Prelude.PreludeAgent, agent))
    expect((yield* tasks).length).toBe(1)
    // The subjects' request and the first assertion's request, and the one task the agent was given.
    expect(report.usage).toMatchObject({
      requests: 2,
      preludeTasks: 1,
      cost: 2.5,
      preludeCosts: { reported: 1, priced: 0, unpriced: 0 }
    })
    expect(report.files[0]?.checks).toMatchObject([
      { verdict: "Holds" },
      { verdict: "NotAssessed", holds: { _tag: "Unanswered", reason: "OverBudget" } }
    ])
  })
)

describe("separate caps", () => {
  const setup = Effect.fnUntraced(function* (options: {
    readonly preludeCost: number | undefined
    /** Whether a trait without a prelude is checked too. It is checked at the same time as the prelude traits, so what the run has cost when a cap stops it then depends on which finishes first. */
    readonly plain: boolean
  }) {
    const prelude = yield* preludeOf(["search the rest of the project for callers of each export"])
    const plain = trait({ name: "plain", subject: "TypeScript modules.", assertion: "The module is short." })
    const prepared = [
      trait({ ...unused, prelude }),
      trait({ ...unused, name: "documented-exports", assertion: "Every export is documented.", prelude })
    ]
    const { layer, project, requests } = yield* workspace({
      // One file, so its prelude traits are checked in a set order, one after the other.
      files: { "src/a.ts": "export const a = 1\n" },
      own: options.plain ? [plain, ...prepared] : prepared,
      answer: () => 0.9,
      cost: 0.01
    })
    const { agent: recording, tasks } = yield* recordingAgent
    const agent: Prelude.PreludeAgentService = {
      carryOut: (task) =>
        Effect.map(recording.carryOut(task), (reply) =>
          options.preludeCost === undefined
            ? reply
            : { ...reply, cost: { dollars: options.preludeCost, basis: "priced" } }
        )
    }
    const run = (stopAfter: TraitRun.Budget) =>
      TraitRun.run({ files: project, selections: [], threshold: half, stopAfter }).pipe(
        Effect.provide(layer),
        Effect.provideService(Prelude.PreludeAgent, agent)
      )
    return { run, tasks, requests }
  })

  const unanswered = (report: TraitRun.Report) =>
    pipe(
      report.files,
      Array.flatMap(({ checks }) => checks),
      Array.flatMap(({ trait, holds }) => (holds?._tag === "Unanswered" ? [{ trait: trait.name, ...holds }] : []))
    )

  it.effect("stops prelude tasks at the prelude cap, and still asks about traits without a prelude", () =>
    Effect.gen(function* () {
      const { run, tasks } = yield* setup({ preludeCost: 2, plain: true })
      const report = yield* run({ prelude: 1 })
      expect((yield* tasks).length).toBe(1)
      expect(report.usage).toMatchObject({ preludeTasks: 1, preludeCost: 2 })
      expect(report.usage.decisionCost).toBeGreaterThan(0)
      // The plain trait and the first prelude trait are answered, and only the second prelude trait is left.
      expect(TraitRun.tally(report)).toMatchObject({ Holds: 2, NotAssessed: 1 })
      expect(unanswered(report)).toEqual([
        {
          trait: "documented-exports",
          _tag: "Unanswered",
          reason: "OverBudget",
          cap: "prelude",
          description:
            "Its prelude was not started, so it was not asked: the prelude tasks had cost $2.00 by then, which reached the prelude cost cap of $1.00."
        }
      ])
      const encoded = yield* S.encodeEffect(TraitRun.Report)(report)
      const text = TraitRun.format(encoded)
      expect(text).toContain(
        "Checks not asked, the run having reached its prelude cost cap (--stop-after-prelude-cost): 1."
      )
      expect(text).toMatch(/Cost: \$2\.0\d \(decisions \$0\.0\d+, preludes \$2\.00\)\./u)
    })
  )

  it.effect("keeps each cap to its own part when both are given", () =>
    Effect.gen(function* () {
      const { run, tasks } = yield* setup({ preludeCost: 2, plain: true })
      // The decision cap is far off, so only the prelude cap stops anything.
      const preludeFirst = yield* run({ decision: 100, prelude: 1 })
      expect((yield* tasks).length).toBe(1)
      expect(Array.map(unanswered(preludeFirst), ({ cap }) => cap)).toEqual(["prelude"])

      // A decision cap reached first stops every request, preludes with them, and names itself.
      const other = yield* setup({ preludeCost: 2, plain: false })
      const decisionFirst = yield* other.run({ decision: 0.005, prelude: 100 })
      expect(decisionFirst.usage.requests).toBe(1)
      expect((yield* other.tasks).length).toBe(0)
      expect(Array.dedupe(Array.map(unanswered(decisionFirst), ({ cap }) => cap))).toEqual(["decision"])
    })
  )

  it.effect("counts prelude tasks toward the total cap", () =>
    Effect.gen(function* () {
      const { run, tasks } = yield* setup({ preludeCost: 2, plain: false })
      const report = yield* run({ total: 1 })
      expect((yield* tasks).length).toBe(1)
      // Once the first prelude has cost more than the total, the second is not started.
      expect(Array.dedupe(Array.map(unanswered(report), ({ cap }) => cap))).toEqual(["total"])
      expect(unanswered(report)[0]?.description).toBe(
        "It was not asked: the run had cost $2.02 by then, which reached the total cost cap of $1.00."
      )
    })
  )

  it.effect("stops an unpriced prelude only under a cap that covers it", () =>
    Effect.gen(function* () {
      const decisionOnly = yield* setup({ preludeCost: undefined, plain: true })
      const report = yield* decisionOnly.run({ decision: 100 })
      expect((yield* decisionOnly.tasks).length).toBe(2)
      expect(unanswered(report)).toEqual([])

      const preludeCapped = yield* setup({ preludeCost: undefined, plain: true })
      const stopped = yield* preludeCapped.run({ prelude: 100 })
      expect((yield* preludeCapped.tasks).length).toBe(1)
      expect(unanswered(stopped)).toMatchObject([
        {
          cap: "prelude",
          description:
            "Its prelude was not started, so it was not asked: the prelude tasks reported no cost, so the prelude cost cap of $100.00 could not be kept."
        }
      ])
    })
  )
})
