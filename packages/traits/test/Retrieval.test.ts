import { assert, layer } from "@effect/vitest"
import { Effect, Option, Schema as S, String } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import {
  assessmentKey,
  AssessmentKeyInput,
  RetrievalObservation,
  RetrievalOutcome,
  RetrievalRequest
} from "../Retrieval/index.ts"
import { Digest, Offset } from "../schema/index.ts"

const signature = RetrievalRequest.make({
  strategy: "signature",
  scope: { project: "tsconfig.json" },
  parameters: { path: "src/main.ts", offset: 12 }
})
const search = RetrievalRequest.make({
  strategy: "search",
  scope: { include: ["src/**/*.ts"] },
  parameters: { literal: "adapt" }
})
const type = RetrievalObservation.make({
  request: signature,
  outcome: RetrievalOutcome.cases.Complete.make({ question: "return-type", evidence: "(x: string) => string" })
})
const matches = RetrievalObservation.make({
  request: search,
  outcome: RetrievalOutcome.cases.Complete.make({ question: "literal-occurrences", evidence: "[]" })
})
const digest = Digest.Digest.make(String.repeat("a", 64))
const changed = Digest.Digest.make(String.repeat("b", 64))
const input = AssessmentKeyInput.make({
  source: { path: "src/main.ts", digest },
  segment: { start: Offset.make(0), end: Offset.make(20) },
  criteria: { path: "traits/example.md", digest },
  policy: digest,
  neighbors: [],
  required: ["return-type", "literal-occurrences"],
  plan: [signature, search],
  observations: [type, matches]
})

layer(CryptoDigest.layerWebCrypto)("Retrieval", (it) => {
  it.effect("allows local reuse only when there are no external requirements", () =>
    Effect.gen(function* () {
      const local = { ...input, plan: [], observations: [] }
      const missing = yield* assessmentKey(local)
      assert.isTrue(Option.isNone(missing))
      const complete = yield* assessmentKey({ ...local, required: [] })
      assert.isTrue(Option.isSome(complete))
    })
  )

  it.effect("one observation suffices when it covers the only requirement", () =>
    Effect.gen(function* () {
      const single = { ...input, plan: [signature], observations: [type] }
      const partial = yield* assessmentKey(single)
      const complete = yield* assessmentKey({ ...single, required: ["return-type"] })
      assert.isTrue(Option.isNone(partial))
      assert.isTrue(Option.isSome(complete))
    })
  )

  it.effect("requires a complete observation for every request in order", () =>
    Effect.gen(function* () {
      for (const observations of [
        [type],
        [type, matches, matches],
        [matches, type],
        [type, { request: search, outcome: RetrievalOutcome.cases.Truncated.make({}) }],
        [type, { request: search, outcome: RetrievalOutcome.cases.Unresolved.make({}) }],
        [type, { request: search, outcome: RetrievalOutcome.cases.Unsupported.make({}) }]
      ]) {
        const key = yield* assessmentKey({ ...input, observations })
        assert.isTrue(Option.isNone(key))
      }
    })
  )

  it.effect("an empty literal search cannot rule out consumers and a signature cannot prove behavior", () =>
    Effect.gen(function* () {
      const complete = yield* assessmentKey(input)
      assert.isTrue(Option.isSome(complete))
      for (const question of ["semantic-consumers", "runtime-behavior"]) {
        const key = yield* assessmentKey({ ...input, required: [question] })
        assert.isTrue(Option.isNone(key))
      }
    })
  )

  it.effect("reuses equivalent requests and invalidates changes to the decision inputs", () =>
    Effect.gen(function* () {
      const base = yield* assessmentKey(input)
      const reordered = { ...signature, parameters: { offset: 12, path: "src/main.ts" } }
      const equivalent = yield* assessmentKey({ ...input, plan: [reordered, search] })
      assert.deepEqual(equivalent, base)
      for (const update of [
        { source: { ...input.source, digest: changed } },
        { criteria: { ...input.criteria, digest: changed } },
        { policy: changed },
        { neighbors: [changed] },
        { segment: { ...input.segment, end: Offset.make(19) } },
        { required: ["return-type"] },
        { observations: [{ ...type, outcome: { ...type.outcome, evidence: "(x: string) => number" } }, matches] },
        { observations: [type, { ...matches, outcome: { ...matches.outcome, evidence: '["register(adapt)"]' } }] }
      ]) {
        const key = yield* assessmentKey({ ...input, ...update })
        assert.isTrue(Option.isSome(key))
        assert.notDeepEqual(key, base)
      }
      for (const request of [
        { ...search, strategy: "exact-search" },
        { ...search, scope: { include: ["**/*.ts"] } },
        { ...search, parameters: { literal: "other" } }
      ]) {
        const plan = [signature, request]
        const stale = yield* assessmentKey({ ...input, plan })
        assert.isTrue(Option.isNone(stale))
        const key = yield* assessmentKey({ ...input, plan, observations: [type, { ...matches, request }] })
        assert.isTrue(Option.isSome(key))
        assert.notDeepEqual(key, base)
      }
    })
  )

  it("leaves request limits to the executor", () => {
    assert.isTrue(
      S.is(AssessmentKeyInput)({
        ...input,
        plan: [signature, search, { ...search, parameters: { literal: "register" } }]
      })
    )
  })
})
