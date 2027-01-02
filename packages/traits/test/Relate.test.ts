import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as DecisionModel from "effect/ai/DecisionModel"
import * as Array from "effect/Array"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Match from "effect/Match"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { relate } from "../Evolution/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"

const trait = (name: string, assertion: string) =>
  `---\nname: ${name}\npurpose: Consistency.\nsubject: Error classes\nassertion: ${assertion}\n---\n`

/** Relates feedback to a trait by the words of the trait's assertion. */
const decisionModel = Layer.effect(
  DecisionModel.DecisionModel,
  DecisionModel.make({
    decide: (request) =>
      Effect.succeed({
        answers: Record.fromEntries(
          Array.flatMap(Record.toEntries(request.decisions), ([name, { instructions }]) => {
            const [label, probability] = Match.value(
              S.is(S.Struct({ trait: S.Struct({ assertion: S.String }) }))(instructions)
                ? instructions.trait.assertion
                : ""
            ).pipe(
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
        metadata: { cost: 0 },
        usage: { inputTokens: 1, outputTokens: 1 }
      })
  })
)

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Evolution.relate", (it) => {
  it.effect("gives the traits feedback is about, most probable first, and leaves out the unrelated", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        "traits/never.trait": trait("never", "Never end the name in Error."),
        "traits/suffix.trait": trait("suffix", "Give the name an Error suffix."),
        "traits/exported.trait": trait("exported", "Name exported errors after their module."),
        "traits/pipes.trait": trait("pipes", "Start with pipe.")
      })
      const services = yield* Layer.build(
        Layer.mergeAll(TraitsSession.layer, TempRepo.layer(root), decisionModel).pipe(
          Layer.provideMerge(TestDatabase.layerLockFromDirectory(root))
        )
      )
      const related = yield* relate("End error class names in Error.").pipe(Effect.provide(services))
      assert.deepEqual<unknown>(related, [
        { trait: "traits/suffix.trait", relation: "covered", probability: 0.9 },
        { trait: "traits/exported.trait", relation: "refines", probability: 0.8 },
        { trait: "traits/never.trait", relation: "contradicts", probability: 0.6 }
      ])
    })
  )
})
