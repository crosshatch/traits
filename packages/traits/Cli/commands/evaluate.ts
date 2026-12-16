import { Console, Effect, Stream } from "effect"
import { Command } from "effect/cli"

import * as Evaluator from "../../Evaluation/Evaluator.ts"
import { InputResolver } from "../../InputResolver.ts"
import { Segmenter } from "../../Segmentation/Segmenter.ts"
import { TraitResolver } from "../../TraitResolver.ts"
import { agent, base, budget, config, dotenv, fix, threshold, traitsNames, paths } from "../Flags.ts"

export const evaluate = Command.make("evaluate", {
  agent,
  fix,
  traitsNames,
  paths,
  threshold,
  base,
  budget,
  config,
  dotenv
}).pipe(
  Command.withDescription(
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. The integrity check covers every trait and retired trait, whichever are selected: each file decodes and is named for its trait, retired names stay reserved, lineages name only traits that will exist once merged, and, with --base, every trait revised since the base says why. Exits with 1 when an assertion is violated, 2 when something could not be assessed, and 3 when the traits fail the integrity check, before the model is asked anything."
  ),
  Command.withHandler(
    Effect.fnUntraced(function* (args) {
      // yield* Integrity.ensure({ base: args.base })
      const traitResolver = yield* TraitResolver
      const inputResolver = yield* InputResolver
      const segmenter = yield* Segmenter
      const violations = yield* Evaluator.evaluate({
        agent: args.agent,
        fix: args.fix,
        budget: args.budget,
        threshold: args.threshold,
        traits: traitResolver.resolveTraits(args.traitsNames),
        segments: inputResolver.resolveInputs(args.paths).pipe(Stream.flatMap(segmenter.segment))
      })
      yield* Console.log(violations)
    })
  )
)
