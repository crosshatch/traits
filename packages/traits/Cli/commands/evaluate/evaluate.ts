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
import * as TraitsJournal from "../../../TraitsJournal/index.ts"
import * as TraitsNodeServices from "../../../TraitsNodeServices.ts"
import * as TraitsState from "../../../TraitsState/index.ts"
import * as TraitsVersion from "../../../TraitsVersion.ts"
import { formatCount } from "../../../util/formatCount.ts"
import * as Mutex from "../../../util/Mutex.ts"
import * as Display from "../../Display.ts"
import * as EnvFile from "../../EnvFile.ts"
import { after, base, budget, dotenv, fixInconclusives, fixViolations, loop, verbose } from "../../Flags.ts"
import * as After from "./After.ts"
import { IncompleteEvaluation } from "./IncompleteEvaluation.ts"
import { printReport } from "./printReport.ts"

/** The report has already been printed. This carries the exit code for a run that found violations. */
class ViolationsFound extends S.TaggedError<ViolationsFound>()("ViolationsFound", {}) {
  override readonly [CliError.userMessage] = "Some assertions are violated."
  override readonly [Runtime.errorExitCode] = 1
}

class LoopRequiresFix extends S.TaggedError<LoopRequiresFix>()("LoopRequiresFix", {}) {
  override readonly [CliError.userMessage] = "--loop requires --fix-violations or --fix-inconclusives."
  override readonly [Runtime.errorExitCode] = 3
}

const sameEvaluation = S.toEquivalence(Evaluation.Evaluation)

export const evaluate = Command.make("evaluate", {
  after,
  base,
  budget,
  dotenv,
  fixInconclusives,
  fixViolations,
  loop,
  verbose
}).pipe(
  Command.withShortDescription("Check files against traits and report violations."),
  Command.withDescription(
    "Checks the integrity of all the traits, then checks files against traits, asking the decision model in the project configuration whether each trait applies and whether its assertion holds. With --fix-inconclusives, validated refinements and their reasons are recorded in traits.journal. Exits with 1 when an assertion is violated, 2 when something could not be assessed or the agent failed, and 3 when the setup has to be fixed: the configuration or the state is invalid or the traits fail the integrity check, before the model is asked anything, or the model's provider rejects the credentials, the account's credits or the model itself. The message then says how to fix it."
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
        if (args.loop !== undefined && !args.fixViolations && !args.fixInconclusives) {
          return yield* LoopRequiresFix.make({})
        }
        const notice = yield* TraitsVersion.updateNotice
        if (Option.isSome(notice)) {
          const prefix = Display.styleStderr("yellowBright", "Warning:")
          yield* Display.diagnostic(`${prefix} ${notice.value}\n`)
        }
        let before = yield* Evaluation.evaluateFromFs()
        const initial = Report.fromEvaluation(before)
        if (initial === undefined) return
        let report: Report.Report = initial
        const fixSource = args.fixViolations && Report.hasViolations(report)
        const refine = args.fixInconclusives && report.inconclusive !== undefined
        if (args.verbose || (!fixSource && !refine)) yield* printReport(report, args.verbose)
        const mode = args.fixViolations ? "fix" : args.after
        for (let pass = 1; ; pass++) {
          const result =
            mode === undefined
              ? { evaluation: before, report, deferredDisputes: undefined }
              : yield* After.run(mode, before, report, args)
          let verified = result.evaluation
          let remaining: Report.Report | undefined = result.report
          let added = 0
          if (args.fixInconclusives && remaining?.inconclusive !== undefined) {
            const previous = remaining
            const revised = yield* Refinement.run(previous, args.verbose).pipe(
              Effect.tapError(() =>
                args.verbose ? Effect.void : printReport(previous, false, result.deferredDisputes)
              )
            )
            if (revised !== undefined) {
              verified = revised
              remaining = Report.fromEvaluation(revised)
            }
            yield* printReport(remaining, args.verbose, result.deferredDisputes, true)
            if (remaining === undefined) {
              const display = yield* Display.stdout
              yield* Display.log(Display.style(display, "green", "No findings remain."), true)
            } else {
              added = Comparison.make(previous, remaining).new
            }
          }
          if (remaining === undefined) return
          const actionable =
            (args.fixViolations && Report.hasViolations(remaining)) ||
            (args.fixInconclusives && remaining.inconclusive !== undefined)
          if (args.loop !== undefined && actionable && !Report.hasIncomplete(remaining)) {
            if (pass >= args.loop) {
              yield* Display.diagnostic(`Fix pass limit reached (${pass}).`)
            } else if (sameEvaluation(before, verified)) {
              yield* Display.diagnostic("Stopping because the evaluation is unchanged.")
            } else {
              yield* Budget.CurrentBudget.use((budget) => budget.check)
              const limit = args.loop === Infinity ? "" : ` of ${args.loop}`
              yield* Display.diagnostic(`Fix pass ${pass + 1}${limit}…`)
              before = verified
              report = remaining
              continue
            }
          }
          if (added > 0) {
            yield* Display.diagnostic(
              `Refinement revealed ${formatCount(added, "new violation")}. Run traits evaluate --fix-violations to address ${added === 1 ? "it" : "them"}.`
            )
          }
          if (Report.hasIncomplete(remaining)) return yield* new IncompleteEvaluation({})
          if (Report.hasViolations(remaining)) return yield* ViolationsFound.make({})
          return
        }
      },
      (effect, { verbose }) =>
        Effect.ensuring(
          effect,
          Effect.gen(function* () {
            const budget = yield* Budget.CurrentBudget
            const spend = yield* budget.spend
            const agentSpawned = yield* AgentSpawned
            const spawned = yield* Ref.get(agentSpawned)
            const footer = DecisionSpend.render(spend, verbose) + (spawned ? " + unknown agent costs" : "")
            yield* Display.diagnostic(Display.styleStderr("dim", footer))
          })
        ),
      (effect, { budget }) => Effect.provide(effect, Budget.layer(budget)),
      Effect.provide(TraitsNodeServices.layer),
      (effect, { dotenv }) => Effect.provide(effect, EnvFile.layer({ dotenv })),
      Effect.provide(
        Layer.merge(TraitsState.layerFromFs, TraitsJournal.layerFromFs).pipe(
          Layer.provideMerge(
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
