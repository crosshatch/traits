import { Console, Effect, Ref, Result, Runtime, Schema as S } from "effect"
import { CliError, Command } from "effect/cli"

import { AgentSpawned } from "../../../Agent/Agent.ts"
import * as DecisionSpend from "../../../Allowance/DecisionSpend.ts"
import * as AllowanceStore from "../../../AllowanceStore/index.ts"
import * as Evaluation from "../../../Evaluation/index.ts"
import * as Refinement from "../../../Refinement.ts"
import * as Comparison from "../../../Report/Comparison.ts"
import * as Report from "../../../Report/index.ts"
import * as TraitsNodeServices from "../../../TraitsNodeServices.ts"
import * as Format from "../../../util/Format.ts"
import * as AllowanceSetup from "../../AllowanceSetup.ts"
import * as Display from "../../Display.ts"
import * as EnvFile from "../../EnvFile.ts"
import { after, allowance, base, dotenv, fixInconclusives, fixViolations, loop, verbose } from "../../Flags.ts"
import * as Progress from "../../Progress.ts"
import * as After from "./After.ts"
import { IncompleteEvaluation } from "./IncompleteEvaluation.ts"
import { printReport } from "./printReport.ts"

/** The report has already been printed. This carries the exit code for a run that found violations. */
export class ViolationsFound extends S.TaggedError<ViolationsFound>()("ViolationsFound", {}) {
  override readonly [CliError.userMessage] = "Some assertions are violated."
  override readonly [Runtime.errorExitCode] = 1
}

export class LoopRequiresFix extends S.TaggedError<LoopRequiresFix>()("LoopRequiresFix", {}) {
  override readonly [CliError.userMessage] = "--loop requires --fix-violations or --fix-inconclusives."
  override readonly [Runtime.errorExitCode] = 3
}

const sameEvaluation = S.toEquivalence(Evaluation.Evaluation)

export const evaluate = Command.make("evaluate", {
  after,
  allowance,
  base,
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
        let before: Evaluation.Evaluation
        let report: Report.Report | undefined
        do {
          before = yield* Evaluation.evaluateFromFs().pipe(Progress.checks)
          report = Report.fromEvaluation(before)
          if (report === undefined) return
        } while (Report.hasUnfundedChecks(report) && (yield* AllowanceSetup.raise))

        const fixSource = args.fixViolations && Report.hasViolations(report)
        const refine = args.fixInconclusives && report.inconclusive !== undefined
        const mode = args.fixViolations ? "fix" : args.after
        // Only the last report gets a glossary, even when a later step fails.
        let definitions = ""
        yield* Effect.addFinalizer(() => (definitions === "" ? Effect.void : Console.log(`${definitions}\n`)))
        if (args.verbose || (!fixSource && !refine)) definitions = yield* printReport(report, args.verbose)
        for (let pass = 1; ; pass++) {
          const result =
            mode === undefined
              ? { evaluation: before, report, deferredDisputes: undefined, definitions: undefined }
              : yield* After.run(mode, before, report, args)
          definitions = result.definitions ?? definitions
          let verified = result.evaluation
          let remaining: Report.Report | undefined = result.report
          let added = 0
          if (args.fixInconclusives && remaining?.inconclusive !== undefined) {
            const previous = remaining
            const refinement = yield* Effect.result(Refinement.run(previous, args.verbose))
            if (Result.isFailure(refinement)) {
              if (!args.verbose) definitions = yield* printReport(previous, false, result.deferredDisputes)
              return yield* refinement.failure
            }
            const revised = refinement.success
            if (revised !== undefined) {
              verified = revised
              remaining = Report.fromEvaluation(revised)
            }
            definitions = yield* printReport(remaining, args.verbose, result.deferredDisputes, true)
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
              yield* Display.diagnostic(`Fix pass limit reached (${pass}).`, true)
            } else if (sameEvaluation(before, verified)) {
              yield* Display.diagnostic("Stopping because the evaluation is unchanged.", true)
            } else {
              yield* AllowanceStore.AllowanceStore.use((allowance) => allowance.assertAvailable)
              const limit = args.loop === Infinity ? "" : ` of ${args.loop}`
              yield* Display.diagnostic(`Fix pass ${pass + 1}${limit}…`, true)
              before = verified
              report = remaining
              continue
            }
          }
          if (added > 0) {
            yield* Display.diagnostic(
              `Refinement revealed ${Format.pluralize(added, "new violation")}. Run traits evaluate --fix-violations to address ${added === 1 ? "it" : "them"}.`,
              true
            )
          }
          if (Report.hasIncomplete(remaining)) return yield* new IncompleteEvaluation({})
          if (Report.hasViolations(remaining)) return yield* ViolationsFound.make({})
          return
        }
      },
      Effect.scoped,
      (effect, { verbose }) =>
        Effect.onExit(effect, () =>
          Effect.gen(function* () {
            const allowance = yield* AllowanceStore.AllowanceStore
            const spend = yield* allowance.sessionSpend
            const status = yield* allowance.status
            const agentSpawned = yield* AgentSpawned
            const spawned = yield* Ref.get(agentSpawned)
            const weekly =
              status.limit === undefined
                ? ""
                : ` · ${Format.count(status.used)} of ${Format.pluralize(status.limit, "token")} used this week`
            const footer = `${DecisionSpend.render(spend, verbose)}${spawned ? " + unknown agent costs" : ""}${weekly}`
            yield* Display.diagnostic(Display.styleStderr("dim", footer))
          })
        ),
      Effect.provide(TraitsNodeServices.layer),
      (effect, { dotenv }) => Effect.provide(effect, EnvFile.layer({ dotenv })),
      (effect, args) =>
        Effect.gen(function* () {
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
          yield* AllowanceSetup.ensure(args.allowance)
          return yield* effect
        }),
      Effect.provide(AllowanceStore.layer)
    )
  )
)
