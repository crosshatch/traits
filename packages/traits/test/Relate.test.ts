import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, Layer, Match, Record, Schema as S, String } from "effect"
import { DecisionModel } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"

import { AllowanceStore } from "../Allowance/index.ts"
import { relate } from "../Evolution/index.ts"
import { Money } from "../schema/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"

const trait = (name: string, assertion: string) =>
  `---\nname: ${name}\npurpose: Consistency.\nsubject: Error classes\nassertion: ${assertion}\n---\n`

const Instructions = S.Struct({ trait: S.Struct({ assertion: S.String }) })

/** Relates feedback to a trait by the words of the trait's assertion. */
const decisionModel = Layer.effect(
  DecisionModel.DecisionModel,
  DecisionModel.make({
    decide: ({ decisions }) =>
      Effect.succeed({
        answers: Record.fromEntries(
          Array.flatMap(Record.toEntries(decisions), ([name, { instructions }]) => {
            const assertion = S.is(Instructions)(instructions) ? instructions.trait.assertion : ""
            const [label, probability] = Match.value(assertion).pipe(
              Match.when(String.includes("suffix"), () => ["covered", 0.9] as const),
              Match.when(String.includes("Never"), () => ["contradicts", 0.6] as const),
              Match.when(String.includes("exported"), () => ["refines", 0.8] as const),
              Match.orElse(() => ["unrelated", 1] as const)
            )
            return [
              [
                name,
                {
                  _tag: "Classify" as const,
                  label,
                  probabilities: {
                    covered: 0,
                    contradicts: 0,
                    refines: 0,
                    unrelated: 1 - probability,
                    [label]: probability
                  }
                }
              ] as const
            ]
          })
        ),
        metadata: { openrouter: { cost: 0 } },
        usage: { inputTokens: 1, outputTokens: 1 }
      })
  })
)

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Evolution.relate", (it) => {
  it.effect("gives the traits feedback is about, most probable first, and leaves out the unrelated", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        "traits/never.md": trait("never", "Never end the name in Error."),
        "traits/suffix.md": trait("suffix", "Give the name an Error suffix."),
        "traits/exported.md": trait("exported", "Name exported errors after their module."),
        "traits/pipes.md": trait("pipes", "Start with pipe.")
      })
      const services = yield* Layer.build(
        Layer.mergeAll(TraitsSession.layer, TempRepo.layer(root), decisionModel).pipe(
          Layer.provideMerge(TestDatabase.lockAt(root))
        )
      )
      yield* AllowanceStore.set(undefined, Money.Unlimited).pipe(Effect.provide(services))
      const related = yield* relate("End error class names in Error.").pipe(Effect.provide(services))
      assert.deepEqual<unknown>(related, [
        { trait: "traits/suffix.md", relation: "covered", probability: 0.9 },
        { trait: "traits/exported.md", relation: "refines", probability: 0.8 },
        { trait: "traits/never.md", relation: "contradicts", probability: 0.6 }
      ])
    })
  )
})
