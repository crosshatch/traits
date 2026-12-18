import { Console, Effect, Layer, Option, Runtime, Schema as S } from "effect"
import { CliError, Command } from "effect/cli"

import * as Budget from "../../Budget/index.ts"
import * as Evaluation from "../../Evaluation/index.ts"
import * as GitRoot from "../../Git/GitRoot.ts"
import * as Report from "../../Report/index.ts"
import * as TraitsNodeServices from "../../TraitsNodeServices.ts"
import * as TraitsState from "../../TraitsState/index.ts"
import * as TraitsVersion from "../../TraitsVersion.ts"
import * as Mutex from "../../util/Mutex.ts"
import * as EnvFile from "../EnvFile.ts"
import * as FixProgress from "../FixProgress.ts"
import { base, budget, dotenv, fix } from "../Flags.ts"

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
  fix,
  base,
  budget,
  dotenv
}).pipe(
  Command.withShortDescription("Check files against traits and report violations."),
  Command.withDescription(
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. The integrity check covers every trait and retired trait, whichever are selected: each file decodes and is named for its trait, retired names stay reserved, lineages name only traits that will exist once merged, and, with --base, every trait revised since the base says why. Exits with 1 when an assertion is violated, 2 when something could not be assessed or the fix agent failed, and 3 when the setup has to be fixed: the configuration or the state is invalid or the traits fail the integrity check, before the model is asked anything, or the model's provider rejects the credentials, the account's credits or the model itself. The message then says how to fix it."
  ),
  Command.withHandler(
    Effect.fn("Cli.Evaluate")(
      function* (args) {
        const notice = yield* TraitsVersion.updateNotice
        if (Option.isSome(notice)) {
          yield* Console.error(notice.value)
        }
        const check = Evaluation.evaluateFromFs.pipe(Effect.map(Report.fromEvaluation))
        let report = yield* check
        if (report === undefined) return
        yield* Console.log(Report.render(report))
        const reply = args.fix ? yield* FixProgress.run(report) : undefined
        if (reply !== undefined) {
          yield* Console.log(reply)
          yield* Console.log("Verifying fixes…")
          const before = report
          report = yield* check
          yield* Console.error(FixProgress.summary(before, report))
          if (report === undefined) {
            yield* Console.log("No violations remain.")
            return
          }
          yield* Console.log(Report.render(report))
        }
        return yield* Report.hasIncomplete(report) ? IncompleteEvaluation.make({}) : ViolationsFound.make({})
      },
      (effect, { budget }) => Effect.provide(effect, Budget.layer(budget)),
      Effect.provide(TraitsNodeServices.layer),
      (effect, { dotenv }) => Effect.provide(effect, EnvFile.layer({ dotenv })),
      Effect.provide(
        TraitsState.layerFromFs.pipe(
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
