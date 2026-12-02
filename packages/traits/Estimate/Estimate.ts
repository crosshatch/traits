import { Array, Effect, Schema as S, Struct } from "effect"
import { DecisionModel } from "effect/ai"

import type { StorageError } from "../StorageError.ts"
import * as DecisionCache from "../TraitRun/DecisionCache.ts"
import * as PlanningModel from "../TraitRun/PlanningModel.ts"
import * as Prelude from "../TraitRun/Prelude.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { TraitReference } from "../TraitSelection/TraitReference.ts"
import type { TraitSelectionId } from "../TraitSelection/TraitSelectionId.ts"
import type { Probability } from "../util/Probability.ts"

/** What a run would ask of the model, as far as can be told without asking it. */
export type ExpectedUsage = typeof ExpectedUsage.Type
export const ExpectedUsage = TraitRun.Usage.mapFields(Struct.omit(["outputTokens", "cost"])).annotate({
  description: "What a run would ask of the model, as far as can be told without asking it."
})

const expected = (usage: TraitRun.Usage) => Struct.omit(usage, ["outputTokens", "cost"])

/** What a run is expected to cost, worked out without asking the model anything: the least it can come to and the most. Tokens are approximated from the size of each request. */
export type Estimate = typeof Estimate.Type
export const Estimate = S.Struct({
  /** The traits that would be run, in order. */
  traits: S.Array(TraitReference).annotateKey({ description: "The traits that would be run, in order." }),
  /** How many files would be checked. */
  files: S.Int.annotateKey({ description: "How many files would be checked." }),
  /** How many files would be skipped for holding no text. */
  skipped: S.Int.annotateKey({ description: "How many files would be skipped for holding no text." }),
  /** How many files would be skipped as generated, such as those Git marks linguist-generated. */
  generated: S.Int.annotateKey({
    description: "How many files would be skipped as generated, such as those Git marks linguist-generated."
  }),
  /** What is certain to be asked: every question that is not already answered, where no trait is found to apply beyond those already known to. */
  atLeast: ExpectedUsage.annotateKey({
    description:
      "What is certain to be asked: every question that is not already answered, where no trait is found to apply beyond those already known to."
  }),
  /** What is asked if every trait is found to apply to every file and segment it is asked about, which no run can exceed. */
  atMost: ExpectedUsage.annotateKey({
    description:
      "What is asked if every trait is found to apply to every file and segment it is asked about, which no run can exceed."
  })
}).annotate({
  description:
    "What a run is expected to cost, worked out without asking the model anything: the least it can come to and the most. Tokens are approximated from the size of each request."
})

/** A stand-in for the agent that carries out preludes, which is never really given anything: every task is counted, and what it would find is the same text for each. */
const planningAgent: Prelude.PreludeAgentService = {
  carryOut: () => Effect.succeed({ found: "What the prelude would find." })
}

/** Works out what a run would cost without asking the model anything, so it needs no model. Answers remembered from earlier runs count as they would in the run, and nothing is added to them. */
export const estimate = Effect.fn("Estimate.estimate")(function* <R = never>(options: {
  readonly files: TraitRun.Files
  /** How the files are divided into the segments that are checked on their own, as a run would get it ready. Every file is checked whole when omitted. */
  readonly segmentation?: Effect.Effect<TraitRun.Segmentation, StorageError, R> | undefined
  readonly selections: ReadonlyArray<TraitSelectionId>
  /** The probability, from 0 to 1, at or above which a trait applies to what is checked, which decides what the remembered answers lead to. */
  readonly threshold: Probability
}) {
  const { files, selections, threshold } = options
  // Got ready once, so that both walks through the run divide the files the same way.
  const segment = options.segmentation === undefined ? undefined : yield* options.segmentation
  // The run reads what is remembered and is kept from adding to it, since the answers it is given here are made up.
  const remembered = yield* DecisionCache.DecisionCache.useSync(DecisionCache.readOnly)
  // What follows a question depends on its answer, so the run is walked through twice: once with no trait applying, and once with every trait applying.
  const walk = Effect.fnUntraced(function* (probability: number) {
    const model = yield* PlanningModel.make(probability)
    // An estimate needs only what each walk counts and costs, so it keeps none of the checks, and the first walk holds next to nothing while the second runs.
    const { report } = yield* TraitRun.summarize({
      files,
      selections,
      threshold,
      ...(segment === undefined ? {} : { segmentation: Effect.succeed(segment) }),
      keep: () => false
    }).pipe(
      Effect.provideService(DecisionModel.DecisionModel, model),
      Effect.provideService(DecisionCache.DecisionCache, remembered),
      Effect.provideService(Prelude.PreludeAgent, planningAgent)
    )
    return report
  })
  const least = yield* walk(0)
  const most = yield* walk(1)
  return Estimate.make({
    traits: least.traits,
    files: least.files.length,
    skipped: least.skipped.length,
    generated: least.generated.length,
    atLeast: expected(least.usage),
    atMost: expected(most.usage)
  })
})

const count = (value: number) => new Intl.NumberFormat("en-US").format(value)

/** What a run would cost at the least and at the most, and what those two mean. */
export const format = (estimate: typeof Estimate.Encoded): string => {
  const bound = ({ inputTokens, preludeTasks, remembered, requests }: typeof ExpectedUsage.Encoded) =>
    `${count(requests)} requests, about ${count(inputTokens)} tokens in, ${preludeTasks > 0 ? `${count(preludeTasks)} prelude tasks for the agent, ` : ""}${count(remembered)} answers remembered from earlier runs`
  const skips = [
    ...(estimate.skipped > 0 ? [`${count(estimate.skipped)} files for holding no text`] : []),
    ...(estimate.generated > 0 ? [`${count(estimate.generated)} files as generated`] : [])
  ]
  return Array.join(
    [
      `Would check ${count(estimate.files)} files against ${estimate.traits.length} traits${Array.isReadonlyArrayNonEmpty(skips) ? `, and skip ${Array.join(skips, " and ")}` : ""}.`,
      `At least: ${bound(estimate.atLeast)}.`,
      `At most: ${bound(estimate.atMost)}.`,
      "The least is what is certain to be asked. The most is reached only if every trait applies to every file and segment it is asked about. Tokens are approximated from the size of each request; nothing was asked of the model."
    ],
    "\n"
  )
}
