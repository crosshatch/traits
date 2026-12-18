import { Effect, Layer, Option, Ref, Runtime, Schema as S } from "effect"
import { CliError, Command } from "effect/cli"

import { AgentSpawned } from "../../../Agent/Agent.ts"
import * as DecisionSpend from "../../../Budget/DecisionSpend.ts"
import * as Budget from "../../../Budget/index.ts"
import * as Evaluation from "../../../Evaluation/index.ts"
import * as GitRoot from "../../../Git/GitRoot.ts"
import * as Refinement from "../../../Refinement.ts"
import * as Comparison from "../../../Report/Comparison.ts"
import * as Report from "../../../Report/index.ts"
import * as TraitsNodeServices from "../../../TraitsNodeServices.ts"
import * as TraitsState from "../../../TraitsState/index.ts"
import * as TraitsVersion from "../../../TraitsVersion.ts"
import { formatCount } from "../../../util/formatCount.ts"
import * as Mutex from "../../../util/Mutex.ts"
import * as Display from "../../Display.ts"
import * as EnvFile from "../../EnvFile.ts"
import { after, base, budget, dotenv, fixInconclusives, fixViolations, verbose } from "../../Flags.ts"
import * as After from "./After.ts"
import { IncompleteEvaluation } from "./IncompleteEvaluation.ts"
import { printReport } from "./printReport.ts"

/** The report has already been printed. This carries the exit code for a run that found violations. */
class ViolationsFound extends S.TaggedError<ViolationsFound>()("ViolationsFound", {}) {
  override readonly [CliError.userMessage] = "Some assertions are violated."
  override readonly [Runtime.errorExitCode] = 1
}

export const evaluate = Command.make("evaluate", {
  after,
  base,
  budget,
  dotenv,
  fixInconclusives,
  fixViolations,
  verbose
}).pipe(
  Command.withShortDescription("Check files against traits and report violations."),
  Command.withDescription(
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. The integrity check covers every trait and retired trait, whichever are selected: each file decodes and is named for its trait, retired names stay reserved, lineages name only traits that will exist once merged, and, with --base, every trait revised since the base says why. Exits with 1 when an assertion is violated, 2 when something could not be assessed or the agent failed, and 3 when the setup has to be fixed: the configuration or the state is invalid or the traits fail the integrity check, before the model is asked anything, or the model's provider rejects the credentials, the account's credits or the model itself. The message then says how to fix it."
  ),
  Command.withHandler(
    Effect.fn("Cli.Evaluate")(
      function* (args) {
        if (args.after !== undefined && (args.fixViolations || args.fixInconclusives)) {
          return yield* CliError.InvalidValue.make({
            kind: "flag",
            option: "after",
            value: args.after,
            expected: "confirm without fix flags"
          })
        }
        const notice = yield* TraitsVersion.updateNotice
        if (Option.isSome(notice)) {
          const prefix = Display.styleStderr("yellowBright", "Warning:")
          yield* Display.diagnostic(`${prefix} ${notice.value}\n`)
        }
        const before = yield* Evaluation.evaluateFromFs()
        const report = Report.fromEvaluation(before)
        if (report === undefined) return
        const fixSource = args.fixViolations && Report.hasViolations(report)
        const refine = args.fixInconclusives && report.inconclusive !== undefined
        if (args.verbose || (!fixSource && !refine)) yield* printReport(report, args.verbose)
        const mode = args.fixViolations ? "fix" : args.after
        const result =
          mode === undefined ? { report, deferredDisputes: undefined } : yield* After.run(mode, before, report, args)
        let remaining = result.report
        if (args.fixInconclusives && remaining?.inconclusive !== undefined) {
          const previous = remaining
          remaining = yield* Refinement.run(previous, args.verbose).pipe(
            Effect.tapError(() => (args.verbose ? Effect.void : printReport(previous, false, result.deferredDisputes)))
          )
          yield* printReport(remaining, args.verbose, result.deferredDisputes, true)
          if (remaining === undefined) {
            const display = yield* Display.stdout
            yield* Display.log(Display.style(display, "green", "No findings remain."), true)
          } else {
            const added = Comparison.make(previous, remaining).new
            if (added > 0) {
              yield* Display.diagnostic(
                `Refinement revealed ${formatCount(added, "new violation")}. Run traits evaluate --fix-violations to address ${added === 1 ? "it" : "them"}.`
              )
            }
          }
        }
        if (remaining === undefined) return
        if (Report.hasIncomplete(remaining)) return yield* new IncompleteEvaluation({})
        if (Report.hasViolations(remaining)) return yield* ViolationsFound.make({})
      },
      (effect, { verbose }) =>
        Effect.ensuring(
          effect,
          Effect.gen(function* () {
            const budget = yield* Budget.CurrentBudget
            const spend = yield* budget.spend
            const spawned = yield* Ref.get(yield* AgentSpawned)
            const footer = DecisionSpend.render(spend, verbose) + (spawned ? " + unknown agent costs" : "")
            yield* Display.diagnostic(Display.styleStderr("dim", footer))
          })
        ),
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
