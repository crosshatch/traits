import { NodeFileSystem } from "@effect/platform-node"
import { describe, expect, layer } from "@effect/vitest"
import type * as Lance from "@lancedb/lancedb"
import { Array, Context, Effect, Layer, Option, Schema as S } from "effect"
import { Digest } from "effect/crypto"

import * as EmbeddingGemma from "../Embedding/EmbeddingGemma.ts"
import { Trait } from "../Trait/Trait.ts"
import * as TraitIndex from "../TraitIndex.ts"
import { isEmbeddingGemmaDownloaded } from "./isEmbeddingGemmaDownloaded.ts"
import { layerVectorDatabase } from "./layerVectorDatabase.ts"
import { readTraits } from "./readTraits.ts"

// Traits that say the opposite of one there is, each as what it is about and what it asserts.
const contradictions: ReadonlyArray<readonly [contradicts: string, subject: string, assertion: string]> = [
  [
    "always-brace-if-bodies",
    "Bodies of if and else branches.",
    "Omit curly braces around single-statement if and else bodies; write them on one line."
  ],
  [
    "blank-lines-between-class-methods",
    "Adjacent methods in classes.",
    "Do not put blank lines between class methods; keep them compact."
  ],
  [
    "effect-retry-and-schedules",
    "Retry behavior.",
    "Write retry loops by hand with a counter and setTimeout rather than using library schedules."
  ],
  [
    "react-state-and-actions-as-atoms",
    "React component state.",
    "Use useState and local handler functions for component state; avoid atom libraries."
  ],
  [
    "catch-tags-for-tagged-errors",
    "Tagged-error recovery in Effect.",
    "Use Effect.catchTag once per error rather than Effect.catchTags."
  ],
  [
    "namespace-imports-for-local-modules",
    "Imports from local modules.",
    "Always use named imports from local modules; never use namespace imports."
  ],
  [
    "effect-based-exception-handling",
    "Code that can throw.",
    "Use plain try/catch blocks for error handling rather than Effect.try."
  ],
  [
    "workspace-packages-first",
    "pnpm-workspace.yaml layout.",
    "Place the catalog section first in pnpm-workspace.yaml, before packages."
  ],
  [
    "minimal-high-value-tests-and-type-first-verification",
    "Test suites.",
    "Aim for exhaustive unit tests covering every function and branch."
  ],
  [
    "unwrap-presence-only-options",
    "Option presence checks.",
    "Use Option.match with onNone and onSome even when only checking presence."
  ]
]

// Pairs of traits about the same thing, which someone changing either would want to read the other of.
const overlapping: ReadonlyArray<readonly [string, string]> = [
  ["namespace-imports-for-local-modules", "choose-import-style-by-api-cohesion"],
  ["operation-specific-service-error-channels", "avoid-unnecessary-operation-error-wrappers"],
  ["operation-specific-service-error-channels", "accurate-service-operation-error-unions"],
  ["accurate-service-operation-error-unions", "omit-broad-internal-error-union-exports"],
  ["inline-small-single-use-helpers", "inline-single-use-schema-and-decision-definitions"],
  ["inline-effect-service-shapes", "infer-service-shapes-from-colocated-make"],
  ["react-state-and-actions-as-atoms", "atom-first-react-state-identity"],
  ["separate-host-specific-service-implementations", "service-colocated-effect-layer-naming"],
  ["preserve-cli-domain-errors-for-recovery", "built-in-effect-cli-user-errors"],
  ["effect-based-exception-handling", "domain-specific-parsing-errors"],
  ["canonical-reusable-schema-descriptions", "schema-descriptions-before-custom-filters"]
]

class Corpus extends Context.Service<
  Corpus,
  {
    /** Every trait, as `TraitIndex` keeps them. */
    readonly index: Lance.Table
    readonly traits: ReadonlyArray<Trait>
  }
>()("traits/test/EmbeddingTraits.test/Corpus") {}

const layerCorpus = Layer.effect(
  Corpus,
  Effect.gen(function* () {
    const traits = yield* readTraits
    if (!Array.isReadonlyArrayNonEmpty(traits)) {
      return yield* Effect.die("The repository has no traits.")
    }
    const index = yield* TraitIndex.sync("index", traits)
    return { index, traits }
  })
).pipe(
  Layer.provideMerge(Layer.mergeAll(EmbeddingGemma.layer, Digest.layerWebCrypto, layerVectorDatabase)),
  Layer.provide(NodeFileSystem.layer)
)

const decodeTrait = S.decodeUnknownEffect(Trait)

describe.skipIf(!isEmbeddingGemmaDownloaded)("the repository's own traits, by their embeddings", () => {
  layer(layerCorpus, { timeout: 300_000 })((it) => {
    describe("the traits nearest a trait", () => {
      it.effect("include the trait a new one contradicts", () =>
        Effect.gen(function* () {
          const { index, traits } = yield* Corpus
          const there = Array.filter(contradictions, ([contradicts]) =>
            Array.some(traits, ({ name }) => name === contradicts)
          )
          const missed = yield* Effect.filter(
            there,
            Effect.fnUntraced(function* ([contradicts, subject, assertion]) {
              const proposed = yield* decodeTrait({ name: "proposed-trait", subject, assertion, purpose: "Proposed." })
              const near = yield* TraitIndex.nearest(index, proposed)
              return !Array.some(near, ({ name }) => name === contradicts)
            }),
            { concurrency: 1 }
          )

          expect(there.length).toBeGreaterThanOrEqual(8)
          expect(missed).toStrictEqual([])
        })
      )

      it.effect("include each of two traits about the same thing, for the other", () =>
        Effect.gen(function* () {
          const { index, traits } = yield* Corpus
          const find = (wanted: string) => Array.findFirst(traits, ({ name }) => name === wanted)
          const there = Array.flatMap(overlapping, ([one, other]) =>
            Option.all([find(one), find(other)]).pipe(
              Option.match({
                onNone: () => [],
                onSome: ([one, other]) => [[one, other] as const, [other, one] as const]
              })
            )
          )
          const missed = yield* Effect.filter(
            there,
            Effect.fnUntraced(function* ([trait, partner]) {
              const near = yield* TraitIndex.nearest(index, trait)
              return !Array.some(near, ({ name }) => name === partner.name)
            }),
            { concurrency: 1 }
          )

          expect(there.length).toBeGreaterThanOrEqual(16)
          expect(Array.map(missed, ([trait, partner]) => `${trait.name} -> ${partner.name}`)).toStrictEqual([])
        })
      )
    })
  })
})
