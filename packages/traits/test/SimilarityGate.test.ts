import { expect, it } from "@effect/vitest"
import { Array, Effect, Layer, Ref, Schema as S, String } from "effect"
import { AiError, EmbeddingModel } from "effect/ai"
import { KeyValueStore } from "effect/persistence"

import * as Estimate from "../Estimate/Estimate.ts"
import * as SimilarityGate from "../TraitRun/SimilarityGate.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { answer, braces, half, name, readme, trait, workspace } from "./_memoryWorkspace.ts"

const files = { "a.ts": "if (x) y() // BAD", "README.md": "# Title" }
const everywhere = trait({ name: "no-secrets", assertion: "No secrets are committed." })

/** A model that embeds a text as whether it mentions if statements and whether it is a README, recording every text it is given. */
const embedder = Effect.fnUntraced(function* (options?: { readonly fails?: boolean }) {
  const embedded = yield* Ref.make<ReadonlyArray<string>>([])
  const model = yield* EmbeddingModel.make({
    embedMany: ({ inputs }) =>
      options?.fails === true
        ? Effect.fail(
            AiError.make({
              module: "Test",
              method: "embedMany",
              reason: AiError.UnknownError.make({ description: "The provider is down." })
            })
          )
        : Effect.as(Ref.update(embedded, Array.appendAll(inputs)), {
            results: Array.map(inputs, (text) => [
              String.includes("if")(text) ? 1 : 0,
              String.includes("README")(text) ? 1 : 0
            ]),
            usage: { inputTokens: undefined }
          })
  })
  return { model, embedded: Ref.get(embedded) }
})

it.effect("finds subjects too unlike a file not to apply without asking, and asks about the rest", () =>
  Effect.gen(function* () {
    const { layer, project, requests } = yield* workspace({ files, own: [braces, readme, everywhere], answer })
    const { model } = yield* embedder()
    const gate = SimilarityGate.layer(0.5).pipe(
      Layer.provide([Layer.succeed(EmbeddingModel.EmbeddingModel, model), KeyValueStore.layerMemory])
    )
    const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
      Effect.provide([layer, gate], { local: true })
    )
    const [a, readmeFile] = report.files
    expect(a?.checks).toEqual([
      {
        trait: name("always-brace"),
        applies: { _tag: "Answered", probability: 0.9 },
        holds: { _tag: "Answered", probability: 0.2 },
        verdict: "Violated"
      },
      { trait: name("concise-readme"), applies: { _tag: "Dissimilar", similarity: 0 }, verdict: "NotApplicable" },
      // A trait with no subject applies everywhere, gate or not.
      { trait: name("no-secrets"), holds: { _tag: "Answered", probability: 0.2 }, verdict: "Violated" }
    ])
    expect(readmeFile?.checks[0]).toEqual({
      trait: name("always-brace"),
      applies: { _tag: "Dissimilar", similarity: 0 },
      verdict: "NotApplicable"
    })
    // Each file's subject question asks only about the subject it is like.
    const asked = yield* requests
    const subjects = Array.filter(Array.flatten(asked), ({ subject }) => subject !== undefined)
    expect(Array.map(subjects, ({ subject }) => subject)).toEqual(["TypeScript if statements.", "README files."])
    const encoded = yield* S.encodeEffect(TraitRun.Report)(report)
    expect(report.usage.dissimilar).toBe(2)
    expect(TraitRun.format(encoded)).toContain("Subject questions left unasked by the similarity gate: 2.")
  })
)

it.effect("embeds each text once, keeping its embedding for later runs", () =>
  Effect.gen(function* () {
    const { layer, project } = yield* workspace({ files, own: [braces, readme], answer })
    const { model, embedded } = yield* embedder()
    const store = yield* Layer.build(KeyValueStore.layerMemory)
    const gate = SimilarityGate.layer(0.5).pipe(
      Layer.provide([Layer.succeed(EmbeddingModel.EmbeddingModel, model), Layer.succeedContext(store)])
    )
    const options = { files: project, selections: [], threshold: half }
    yield* TraitRun.run(options).pipe(Effect.provide([layer, gate], { local: true }))
    const first = yield* embedded
    expect(first).toHaveLength(4)
    // A new gate, as a later run has, reads what the first kept rather than embedding it again.
    yield* TraitRun.run(options).pipe(Effect.provide([layer, gate], { local: true }))
    const second = yield* embedded
    expect(second).toEqual(first)
  })
)

it.effect("asks every subject question when the embedding model fails", () =>
  Effect.gen(function* () {
    const { layer, project } = yield* workspace({ files, own: [braces, readme], answer })
    const { model } = yield* embedder({ fails: true })
    const gate = SimilarityGate.layer(0.5).pipe(
      Layer.provide([Layer.succeed(EmbeddingModel.EmbeddingModel, model), KeyValueStore.layerMemory])
    )
    const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
      Effect.provide([layer, gate], { local: true })
    )
    const applies = Array.flatMap(report.files, ({ checks }) => Array.map(checks, (check) => check.applies?._tag))
    expect(applies).toEqual(["Answered", "Answered", "Answered", "Answered"])
  })
)

it.effect("counts what the gate leaves unasked in an estimate, using only kept embeddings without a model", () =>
  Effect.gen(function* () {
    const { layer, project } = yield* workspace({ files, own: [braces, readme], answer })
    const { model } = yield* embedder()
    const store = yield* Layer.build(KeyValueStore.layerMemory)
    const options = { files: project, selections: [], threshold: half }
    const kept = SimilarityGate.layerKept(0.5).pipe(Layer.provide(Layer.succeedContext(store)))

    // Nothing is kept yet, so nothing can be judged, and every subject is counted as asked.
    const before = yield* Estimate.estimate(options).pipe(Effect.provide([layer, kept], { local: true }))
    expect(before.atLeast).toMatchObject({ requests: 2 })
    expect(before.atLeast.dissimilar).toBeUndefined()

    const gate = SimilarityGate.layer(0.5).pipe(
      Layer.provide([Layer.succeed(EmbeddingModel.EmbeddingModel, model), Layer.succeedContext(store)])
    )
    yield* Estimate.estimate(options).pipe(Effect.provide([layer, gate], { local: true }))
    const after = yield* Estimate.estimate(options).pipe(Effect.provide([layer, kept], { local: true }))
    // Each file is still asked about the subject it is like, in a smaller request.
    expect(after.atLeast).toMatchObject({ requests: 2, dissimilar: 2 })
    expect(after.atLeast.inputTokens).toBeLessThan(before.atLeast.inputTokens)
    const encoded = yield* S.encodeEffect(Estimate.Estimate)(after)
    expect(Estimate.format(encoded)).toContain("2 subject questions left unasked by the similarity gate")
  })
)
