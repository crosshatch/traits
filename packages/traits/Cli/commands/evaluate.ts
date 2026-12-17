import { Console, Effect, Layer, Runtime, Schema as S } from "effect"
import { CliError, Command } from "effect/cli"

import * as Evaluation from "../../Evaluation/index.ts"
import * as GitRoot from "../../Git/GitRoot.ts"
import { InputResolver } from "../../Input/index.ts"
import * as Preflight from "../../Preflight/index.ts"
import * as Report from "../../Report/index.ts"
import { TraitResolver } from "../../Trait/index.ts"
import * as TraitsLock from "../../TraitsLock/index.ts"
import * as Mutex from "../../util/Mutex.ts"
import { agent, base, budget, config, dotenv, fix, threshold, traitsNames, paths } from "../Flags.ts"

/** The report has already been printed. This carries the exit code for a run that found violations. */
class ViolationsFound extends S.TaggedError<ViolationsFound>()("ViolationsFound", {}) {
  override readonly [CliError.userMessage] = "Some assertions are violated."
  override readonly [Runtime.errorExitCode] = 1
}

/** The report has already been printed. This carries the exit code for a run that could not check everything. */
class IncompleteEvaluation extends S.TaggedError<IncompleteEvaluation>()("IncompleteEvaluation", {}) {
  override readonly [CliError.userMessage] = "Some checks could not be completed."
  override readonly [Runtime.errorExitCode] = 2
}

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
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. The integrity check covers every trait and retired trait, whichever are selected: each file decodes and is named for its trait, retired names stay reserved, lineages name only traits that will exist once merged, and, with --base, every trait revised since the base says why. Exits with 1 when an assertion is violated, 2 when something could not be assessed, and 3 when the configuration or the lock is invalid or the traits fail the integrity check, before the model is asked anything; the message then says how to fix the setup."
  ),
  Command.withHandler(
    Effect.fnUntraced(
      function* (args) {
        yield* Preflight.run({ config: args.config })
        const traitResolver = yield* TraitResolver
        const inputResolver = yield* InputResolver
        const store = yield* TraitsLock.TraitsLockStore
        const lock = yield* store.read
        const evaluation = yield* Evaluation.evaluate({
          agent: args.agent,
          budget: args.budget,
          threshold: args.threshold,
          cached: TraitsLock.lookup(lock),
          traits: traitResolver.resolveTraits(args.traitsNames),
          inputs: inputResolver.resolveInputs(args.paths)
        })
        yield* store.update((current) => TraitsLock.merge(current, evaluation))
        const report = Report.fromEvaluation(evaluation)
        if (report !== undefined) {
          yield* Console.log(Report.render(report))
          return yield* Report.hasIncomplete(report) ? IncompleteEvaluation.make({}) : ViolationsFound.make({})
        }
      },
      Effect.provide(
        TraitsLock.layer.pipe(
          Layer.provide(
            GitRoot.GitRoot.pipe(
              Effect.map(({ root }) => Mutex.layer(root)),
              Layer.unwrap
            )
          ),
          Layer.provideMerge(GitRoot.layer)
        )
      )
    )
  )
)
