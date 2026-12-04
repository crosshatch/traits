import { expect, it } from "@effect/vitest"
import { Array, Effect, Layer, pipe, Predicate, Record, Schema as S, Semaphore, Stream, String } from "effect"
import { DecisionModel, LanguageModel, OpenAiStructuredOutput } from "effect/ai"

import * as Trait from "../Trait.ts"
import { derive } from "../TraitDerivation.ts"
import { TraitsContext } from "../TraitsContext.ts"
import * as TraitStore from "../TraitStore.ts"

const name = Trait.TraitName.make("indentation")
const original = Trait.Trait.make({
  name,
  subject: Trait.TraitSubject.make("Code indentation."),
  assertion: Trait.TraitAssertion.make("Use tabs for indentation."),
  purpose: Trait.TraitPurpose.make("Keep indentation consistent.")
})
const proposedTrait = Trait.Trait.make({
  ...original,
  assertion: Trait.TraitAssertion.make("Use two spaces for indentation.")
})

const harness = Effect.fn("test.harness")(function* (options: {
  readonly responseText?: string | undefined
  readonly unaffected?: Trait.Trait | undefined
  readonly relationships: Readonly<Record<Trait.TraitName, "distinct" | "clarification" | "conflict">>
  readonly generality?: "reusable" | "situation-specific" | undefined
}) {
  const stored = new Map([[original.name, original]])
  if (options.unaffected !== undefined) stored.set(options.unaffected.name, options.unaffected)
  const mutations: Array<string> = []
  const requests: Array<LanguageModel.ProviderOptions> = []
  const comparisons: Array<DecisionModel.ProviderOptions> = []
  const generalityChecks: Array<DecisionModel.ProviderOptions> = []
  const decisionModel = yield* DecisionModel.make({
    decide: Effect.fnUntraced(function* (request) {
      if (Predicate.hasProperty(request.decisions, "generality")) {
        generalityChecks.push(request)
        const label = options.generality ?? "reusable"
        return {
          answers: {
            generality: {
              _tag: "Classify",
              label,
              probabilities: {
                reusable: label === "reusable" ? 1 : 0,
                "situation-specific": label === "reusable" ? 0 : 1
              }
            }
          },
          usage: { inputTokens: 0, outputTokens: 0 }
        }
      }
      let label = "atomic"
      let labels = ["atomic", "decomposable"]
      if (Predicate.hasProperty(request.state, "trait")) {
        comparisons.push(request)
        const trait = yield* pipe(request.state.trait, S.decodeUnknownEffect(Trait.Trait), Effect.orDie)
        label = options.relationships[trait.name] ?? (yield* Effect.die(`Missing relationship for ${trait.name}`))
        labels = ["distinct", "covered", "clarification", "conflict", "inconclusive"]
      }
      return {
        answers: {
          assessment: {
            _tag: "Classify",
            label,
            probabilities: pipe(
              labels,
              Array.map((key) => [key, key === label ? 1 : 0] as const),
              Record.fromEntries
            )
          }
        },
        usage: { inputTokens: 0, outputTokens: 0 }
      }
    })
  })
  const languageModel = yield* LanguageModel.make({
    generateText: (request) => {
      requests.push(request)
      return Effect.succeed([
        {
          type: "text",
          text: options.responseText ?? JSON.stringify({ traits: [proposedTrait] })
        }
      ])
    },
    streamText: () => Stream.empty,
    codecTransformer: OpenAiStructuredOutput.toCodecOpenAI
  })
  // Serialized Markdown stands in for its content hash: equal text means an equal version.
  const versionOf = (trait: Trait.Trait) => TraitStore.ContentHash.make(Trait.serialize(trait))
  const sameExpectation = S.toEquivalence(TraitStore.TraitExpectation)
  const control = { conflictOnCommit: false }
  const store = TraitStore.TraitStore.of({
    refresh: Effect.void,
    ls: Effect.sync(() => [...stored.values()]),
    snapshot: Effect.sync(() => {
      const traits = Array.map([...stored.values()], (trait) => ({ trait, version: versionOf(trait) }))
      return { traits, version: TraitStore.ContentHash.make(JSON.stringify(traits)) }
    }),
    get: (name) =>
      Effect.suspend(() => {
        const trait = stored.get(name)
        return trait === undefined ? TraitStore.TraitNotFoundError.make({ traitName: name }) : Effect.succeed(trait)
      }),
    commit: (changes) =>
      Effect.suspend(() => {
        const current = (traitName: Trait.TraitName) => {
          const trait = stored.get(traitName)
          return trait === undefined
            ? TraitStore.TraitExpectation.cases.Absent.make({})
            : TraitStore.TraitExpectation.cases.Present.make({ version: versionOf(trait) })
        }
        const conflicts = Array.filter(changes, (change) =>
          TraitStore.TraitChange.guards.Put(change)
            ? !sameExpectation(change.expected, current(change.trait.name))
            : !sameExpectation(
                TraitStore.TraitExpectation.cases.Present.make({ version: change.version }),
                current(change.traitName)
              )
        )
        if (control.conflictOnCommit || conflicts.length > 0)
          return TraitStore.TraitChangedError.make({
            traitNames: Array.map(changes, (change) =>
              TraitStore.TraitChange.guards.Put(change) ? change.trait.name : change.traitName
            )
          })
        for (const change of changes) {
          if (TraitStore.TraitChange.guards.Remove(change)) {
            mutations.push("rm")
            stored.delete(change.traitName)
          } else {
            mutations.push(TraitStore.TraitExpectation.guards.Absent(change.expected) ? "add" : "update")
            stored.set(change.trait.name, change.trait)
          }
        }
        return Effect.void
      })
  })
  const semaphore = yield* Semaphore.make(4)
  const layer = Layer.mergeAll(
    Layer.succeed(DecisionModel.DecisionModel, decisionModel),
    Layer.succeed(LanguageModel.LanguageModel, languageModel),
    Layer.succeed(TraitStore.TraitStore, store),
    Layer.succeed(TraitsContext, {
      configRoot: "/test",
      excludes: [],
      asDecision: semaphore.withPermits(1),
      asFileRead: semaphore.withPermits(1),
      config: {
        decisionConcurrency: 4,
        fileReadConcurrency: 16,
        excludeGitignored: true,
        excludes: [],
        layerDecisionModel: Layer.succeed(DecisionModel.DecisionModel, decisionModel),
        layerLanguageModel: Layer.succeed(LanguageModel.LanguageModel, languageModel)
      }
    })
  )
  return { stored, mutations, requests, comparisons, generalityChecks, control, layer }
})

it.effect(
  "returns generalization guidance without comparing or writing when a proposal is situation-specific",
  Effect.fnUntraced(function* () {
    const test = yield* harness({ relationships: { [name]: "distinct" }, generality: "situation-specific" })
    const proposal = Trait.Trait.make({ ...proposedTrait, name: Trait.TraitName.make("new-proposal") })
    for (const approved of [undefined, true]) {
      const result = yield* derive({ proposedTrait: proposal, approved }).pipe(Effect.provide(test.layer))
      expect(result).toMatchObject({
        _tag: "TooSpecific",
        instructions: expect.stringContaining("recurring class of situations")
      })
    }
    expect(test.comparisons).toEqual([])
    expect(test.mutations).toEqual([])
    expect(test.generalityChecks).toHaveLength(2)
  })
)

it.effect(
  "checks generality once per pending proposal and reminds about uncaptured guidance after saving",
  Effect.fnUntraced(function* () {
    const test = yield* harness({ relationships: { [name]: "distinct" } })
    const proposal = Trait.Trait.make({ ...proposedTrait, name: Trait.TraitName.make("new-proposal") })
    const pending = yield* derive({ proposedTrait: proposal }).pipe(Effect.provide(test.layer))
    expect(pending._tag).toBe("ApprovalRequired")
    const saved = yield* derive({ proposedTrait: proposal, approved: true }).pipe(Effect.provide(test.layer))
    expect(saved).toMatchObject({
      _tag: "Created",
      instructions: expect.stringContaining("reusable guidance not yet captured")
    })
    expect(test.generalityChecks).toHaveLength(1)
  })
)

it.effect(
  "preserves approved actions while reassessing after an unrelated save",
  Effect.fnUntraced(function* () {
    const first = Trait.Trait.make({ ...proposedTrait, name: Trait.TraitName.make("first-pending") })
    const second = Trait.Trait.make({ ...proposedTrait, name: Trait.TraitName.make("second-pending") })
    for (const proposals of [
      [first, second],
      [second, first]
    ] as const) {
      const test = yield* harness({
        relationships: { [name]: "distinct", [first.name]: "distinct", [second.name]: "distinct" }
      })
      for (const proposal of proposals) {
        const result = yield* derive({ proposedTrait: proposal }).pipe(Effect.provide(test.layer))
        expect(result._tag).toBe("ApprovalRequired")
      }
      const comparisons = test.comparisons.length
      const saved = yield* derive({ proposedTrait: proposals[0], approved: true }).pipe(Effect.provide(test.layer))
      expect(saved._tag).toBe("Created")
      expect(test.comparisons).toHaveLength(comparisons)

      const next = yield* derive({ proposedTrait: proposals[1], approved: true }).pipe(Effect.provide(test.layer))
      expect(next._tag).toBe("Created")
      expect(test.comparisons.length).toBeGreaterThan(comparisons)
      expect(test.mutations).toEqual(["add", "add"])
    }
  })
)

it.effect(
  "saves concurrently approved proposals without re-prompting",
  Effect.fnUntraced(function* () {
    const proposals = Array.makeBy(4, (index) =>
      Trait.Trait.make({
        ...proposedTrait,
        name: Trait.TraitName.make(`concurrent-${index}`)
      })
    )
    const relationships = pipe(
      proposals,
      Array.map((proposal) => [proposal.name, "distinct"] as const),
      Record.fromEntries
    )
    const test = yield* harness({ relationships: { ...relationships, [name]: "distinct" } })
    const pending = yield* Effect.forEach(
      proposals,
      Effect.fnUntraced(function* (proposal) {
        return yield* derive({ proposedTrait: proposal })
      }),
      { concurrency: "unbounded" }
    ).pipe(Effect.provide(test.layer))
    expect(Array.map(pending, (result) => result._tag)).toEqual(Array.makeBy(4, () => "ApprovalRequired"))
    const saved = yield* Effect.forEach(
      proposals,
      Effect.fnUntraced(function* (proposal) {
        return yield* derive({ proposedTrait: proposal, approved: true })
      }),
      { concurrency: "unbounded" }
    ).pipe(Effect.provide(test.layer))
    expect(Array.map(saved, (result) => result._tag)).toEqual(Array.makeBy(4, () => "Created"))
    expect(test.mutations).toEqual(Array.makeBy(4, () => "add"))
  })
)

it.effect(
  "requires new consent when reassessment changes a creation into an update or reconciliation",
  Effect.fnUntraced(function* () {
    for (const relationship of ["clarification", "conflict"] as const) {
      const relationships: Record<Trait.TraitName, "distinct" | "clarification" | "conflict"> = { [name]: "distinct" }
      const test = yield* harness({ relationships })
      const proposal = Trait.Trait.make({ ...proposedTrait, name: Trait.TraitName.make("new-proposal") })
      const pending = yield* derive({ proposedTrait: proposal }).pipe(Effect.provide(test.layer))
      expect(pending._tag).toBe("ApprovalRequired")
      test.stored.set(name, Trait.Trait.make({ ...original, body: Trait.TraitBody.make("Changed target.") }))
      relationships[name] = relationship
      const changed = yield* derive({ proposedTrait: proposal, approved: true }).pipe(Effect.provide(test.layer))
      expect(changed._tag).toBe("ApprovalRequired")
      expect(test.mutations).toEqual([])
      expect(test.requests).toEqual([])
    }
  })
)

it.effect(
  "reassesses changed approval inputs and requires fresh consent without writing",
  Effect.fn("test.TraitDerivation.staleApproval")(function* () {
    for (const change of ["proposal", "store"] as const) {
      const test = yield* harness({ relationships: { [name]: "clarification" } })
      const first = yield* derive({ proposedTrait }).pipe(Effect.provide(test.layer))
      expect(first._tag).toBe("ApprovalRequired")
      const before = test.comparisons.length
      if (change === "store")
        test.stored.set(name, Trait.Trait.make({ ...original, body: Trait.TraitBody.make("New supporting context.") }))
      const proposal =
        change === "proposal"
          ? Trait.Trait.make({ ...proposedTrait, purpose: Trait.TraitPurpose.make("Clarified purpose.") })
          : proposedTrait
      const stale = yield* derive({ proposedTrait: proposal, approved: true }).pipe(Effect.provide(test.layer))
      expect(stale._tag).toBe("ApprovalRequired")
      expect(test.comparisons.length).toBeGreaterThan(before)
      expect(test.mutations).toEqual([])
      const refreshed = test.comparisons.length
      const saved = yield* derive({ proposedTrait: proposal, approved: true }).pipe(Effect.provide(test.layer))
      expect(saved._tag).toBe("Updated")
      expect(test.comparisons).toHaveLength(refreshed)
    }
  })
)

it.effect(
  "approves and persists the complete caller trait without generation for creation and clarification",
  Effect.fnUntraced(function* () {
    const proposal = Trait.Trait.make({
      ...proposedTrait,
      name: Trait.TraitName.make("state-updates"),
      subject: Trait.TraitSubject.make("State edits in TSX, except in generated components."),
      purpose: Trait.TraitPurpose.make("Keep state updates consistent."),
      body: Trait.TraitBody.make("Update the state operation.\n\nA supporting example.\n")
    })
    for (const relationship of ["distinct", "clarification"] as const) {
      const test = yield* harness({ relationships: { [name]: relationship } })
      const pending = yield* derive({
        proposedTrait: proposal
      }).pipe(Effect.provide(test.layer))
      expect(pending).toMatchObject({
        _tag: "ApprovalRequired",
        message: expect.stringContaining(
          pipe(
            Trait.serialize(proposal),
            String.replace("name: state-updates", `name: ${relationship === "distinct" ? "state-updates" : name}`)
          )
        )
      })
      expect(test.mutations).toEqual([])
      const comparisonsBeforeApproval = test.comparisons.length
      const result = yield* derive({
        proposedTrait: proposal,
        approved: true
      }).pipe(Effect.provide(test.layer))
      expect(result).toMatchObject({
        _tag: relationship === "distinct" ? "Created" : "Updated",
        instructions: expect.stringContaining(`Saved traits: ${relationship === "distinct" ? "state-updates" : name}.`),
        trait: { ...proposal, name: relationship === "distinct" ? "state-updates" : name }
      })
      expect(test.comparisons).toHaveLength(comparisonsBeforeApproval)
      expect(test.stored.get(relationship === "distinct" ? proposal.name : name)).toEqual({
        ...proposal,
        name: relationship === "distinct" ? proposal.name : name
      })
      if (relationship === "clarification") {
        const cleared = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer))
        expect(cleared).toMatchObject({ _tag: "Updated", trait: proposedTrait })
        expect(test.stored.get(name)).toEqual(proposedTrait)
      }
      expect(test.requests).toEqual([])
    }
  })
)

it.effect(
  "updates a same-named trait the comparison judged distinct instead of failing",
  Effect.fnUntraced(function* () {
    const test = yield* harness({ relationships: { [name]: "distinct" } })
    const pending = yield* derive({ proposedTrait }).pipe(Effect.provide(test.layer))
    expect(pending).toMatchObject({
      _tag: "ApprovalRequired",
      message: expect.stringContaining(`Clarify trait ${name}?`)
    })
    expect(test.mutations).toEqual([])
    const saved = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer))
    expect(saved).toMatchObject({ _tag: "Updated", trait: proposedTrait })
    expect(test.mutations).toEqual(["update"])
    expect(test.stored.get(name)).toEqual(proposedTrait)
  })
)

it.effect(
  "scopes post-save verification to the current task and distinguishes saving from auditing",
  Effect.fnUntraced(function* () {
    for (const relationship of ["distinct", "clarification", "conflict"] as const) {
      const test = yield* harness({ relationships: { [name]: relationship } })
      const result = yield* derive({
        proposedTrait: Trait.Trait.make({ ...proposedTrait, name: Trait.TraitName.make("state-updates") }),
        approved: true
      }).pipe(Effect.provide(test.layer))
      expect(result._tag).toBe(
        relationship === "distinct" ? "Created" : relationship === "clarification" ? "Updated" : "Resolved"
      )
      if (!("instructions" in result)) throw new Error("Expected post-save instructions")
      for (const requirement of [
        `Saved traits: ${relationship === "distinct" ? "state-updates" : name}.`,
        "files changed or directly involved in the current task",
        "saved trait names",
        "Do not automatically expand this into a repository-wide audit",
        "already reviewed against these exact requirements",
        "Respect each trait's subject scope and configured exclusions",
        "dependencies, reference repositories, generated output, lockfiles, Git metadata, secrets, .env files, credentials, and binary assets",
        "minimal behavior-preserving edits",
        "rerun check_traits on corrected files, and run relevant verification",
        "ask before behavior-changing fixes or ambiguous interpretations",
        "Distinguish preference saved from implementation reviewed and repository audited",
        "If no files in the current task are eligible"
      ]) {
        expect(result.instructions).toContain(requirement)
      }
    }
  })
)

it.effect(
  "does not generate replacements or mutate traits before approval",
  Effect.fnUntraced(function* () {
    const test = yield* harness({ relationships: { [name]: "conflict" } })
    const result = yield* derive({ proposedTrait }).pipe(Effect.provide(test.layer))
    expect(result._tag).toBe("ApprovalRequired")
    expect(test.requests).toEqual([])
    expect(test.mutations).toEqual([])
  })
)

it.effect(
  "requests explicit JSON and updates reused names without deleting replacements",
  Effect.fnUntraced(function* () {
    const test = yield* harness({ relationships: { [name]: "conflict" } })
    test.stored.set(
      name,
      Trait.Trait.make({
        ...original,
        subject: Trait.TraitSubject.make("Code indentation in TypeScript, except in generated files."),
        body: Trait.TraitBody.make("Original context.")
      })
    )
    const result = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer))
    expect(result._tag).toBe("Resolved")
    expect(result).toMatchObject({
      instructions: expect.stringContaining("files changed or directly involved in the current task")
    })
    expect(test.mutations).toEqual(["update"])
    expect(test.stored.get(name)).toEqual(proposedTrait)
    expect(
      pipe(
        test.stored.values(),
        Array.fromIterable,
        Array.map((trait) => trait.assertion)
      )
    ).toEqual([proposedTrait.assertion])
    expect(test.requests).toHaveLength(1)
    expect(test.requests[0]?.prompt.content[0]).toMatchObject({
      role: "system",
      content: expect.stringContaining('Return only a JSON object with this shape: {"traits":[{"name":')
    })
  })
)

it.effect(
  "leaves originals untouched when generation returns invalid output",
  Effect.fnUntraced(function* () {
    for (const responseText of ["Use two spaces for indentation.", '{"traits":[]}']) {
      const test = yield* harness({ responseText, relationships: { [name]: "conflict" } })
      const error = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer), Effect.flip)
      expect(error).toMatchObject({
        module: "LanguageModel",
        method: "generateObject",
        reason: { _tag: "StructuredOutputError" }
      })
      expect(test.mutations).toEqual([])
      expect([...test.stored.values()]).toEqual([original])
    }
  })
)

it.effect(
  "rejects duplicate replacement names and unaffected-name collisions before any writes",
  Effect.fnUntraced(function* () {
    const unaffected = Trait.Trait.make({
      name: Trait.TraitName.make("unrelated"),
      subject: Trait.TraitSubject.make("Other artifacts."),
      assertion: Trait.TraitAssertion.make("Keep unrelated requirements."),
      purpose: Trait.TraitPurpose.make("Preserve independent conventions.")
    })
    for (const names of [
      ["replacement", "replacement"],
      ["replacement", unaffected.name]
    ]) {
      const test = yield* harness({
        relationships: { [name]: "conflict", [unaffected.name]: "distinct" },
        unaffected,
        responseText: JSON.stringify({
          traits: Array.map(names, (name) => ({
            ...proposedTrait,
            name
          }))
        })
      })
      const error = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer), Effect.flip)
      expect(error).toBeInstanceOf(TraitStore.TraitAlreadyExistsError)
      expect(test.mutations).toEqual([])
      expect([...test.stored.values()]).toEqual([original, unaffected])
    }
  })
)

it.effect(
  "saves a new replacement name before removing the original",
  Effect.fnUntraced(function* () {
    const replacementName = Trait.TraitName.make("two-space-indentation")
    const test = yield* harness({
      relationships: { [name]: "conflict" },
      responseText: JSON.stringify({
        traits: [{ ...proposedTrait, name: replacementName }]
      })
    })
    const result = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer))
    expect(result._tag).toBe("Resolved")
    expect(test.mutations).toEqual(["add", "rm"])
    expect([...test.stored.keys()]).toEqual([replacementName])
  })
)

it.effect(
  "requires fresh consent when another process changes a target after approval",
  Effect.fn("test.TraitDerivation.concurrentWrite")(function* () {
    const test = yield* harness({ relationships: { [name]: "clarification" } })
    const pending = yield* derive({ proposedTrait }).pipe(Effect.provide(test.layer))
    expect(pending._tag).toBe("ApprovalRequired")
    // The store's index has not yet observed the other process's write, so only the commit detects it.
    test.control.conflictOnCommit = true
    const conflicted = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer))
    expect(conflicted).toMatchObject({ _tag: "ApprovalRequired", message: expect.stringContaining("changed") })
    expect(test.mutations).toEqual([])
    test.control.conflictOnCommit = false
    const reapproval = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer))
    expect(reapproval).toMatchObject({ _tag: "ApprovalRequired", message: expect.stringContaining("Clarify trait") })
    const saved = yield* derive({ proposedTrait, approved: true }).pipe(Effect.provide(test.layer))
    expect(saved._tag).toBe("Updated")
    expect(test.mutations).toEqual(["update"])
  })
)
