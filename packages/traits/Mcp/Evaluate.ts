import { Effect, FileSystem, Option, Path, Record, Schema as S, Semaphore, String } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { HttpClient } from "effect/http"
import { ChildProcessSpawner } from "effect/process"

import { CurrentBudget } from "../Budget/index.ts"
import * as Evaluation from "../Evaluation/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Report from "../Report/index.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import * as TraitsNodeServices from "../TraitsNodeServices.ts"
import * as TraitsState from "../TraitsState/index.ts"
import * as BudgetInit from "./Elicitations/BudgetInit.ts"
import * as BudgetTopOff from "./Elicitations/BudgetTopOff.ts"

export type EvaluateResult = typeof EvaluateResult.Type
export const EvaluateResult = S.Struct({
  report: Report.Report.annotateKey({
    description:
      "The violations, with the guidance of each violated trait, and the checks that could not finish. Omitted when nothing needs attention."
  }).pipe(S.optionalKey)
})

/** The services the tool needs from the server, besides the client that calls it. */
export const services = [
  TraitsState.TraitsStateStore,
  GitRoot,
  FileSystem.FileSystem,
  Path.Path,
  ChildProcessSpawner.ChildProcessSpawner,
  Digest.Digest,
  HttpClient.HttpClient,
  CurrentBudget,
  Segmenter
] as const

export const Evaluate = Tool.make("evaluate", {
  description: String.stripMargin(`
  | Call this tool whenever a project file or directory changes, or a command runs that may have changed one, including your own fixes. If unsure whether anything changed, call it.
  | Checks files against traits, the project's conventions. Results are cached per file except for traits with preludes, which gather fresh evidence on each evaluation. It takes no arguments. The first call of a session asks the user for a spending budget; if they decline, nothing is evaluated. When the budget runs out, the user is asked to top it off; if they decline, the remaining checks are reported as incomplete.
  | Returns { report }, with report omitted when nothing is violated and every check finished. Otherwise it lists each file's violations and incomplete checks, plus guidance for each violated trait. adherence is the probability that the assertion holds; near the threshold it may be a false positive, so verify before editing. Incomplete checks are informational: never edit on their basis. Each gives the reason it could not finish, and the next call tries it again, which cannot help a RequestRejected one until the file or the configured model changes. If any remain when you report your work, tell the user which and why.
  | A failure is not a clean check. Its message says how to fix the setup, or what only the user can fix, such as credentials or credits with the model's provider. Fix what you can, tell the user what you cannot, then call again.
  `),
  success: EvaluateResult,
  failure: S.ErrorInstance(),
  dependencies: [...services, McpSchema.McpServerClient]
})
  .annotate(Tool.Title, "Evaluate Traits")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Evaluate)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const semaphore = yield* Semaphore.make(1)
    return {
      evaluate: Effect.fn("Mcp.evaluate")(
        function* () {
          const budget = yield* CurrentBudget
          const limit = yield* budget.limit
          if (Option.isNone(limit)) {
            const amount = yield* BudgetInit.request
            yield* budget.add(amount)
          }
          while (true) {
            const evaluation = yield* Evaluation.evaluateFromFs
            const exhausted = Record.some(evaluation.files, ({ traits }) =>
              Record.some(
                traits,
                (outcome) => outcome._tag === "Incomplete" && outcome.reason._tag === "BudgetExhausted"
              )
            )
            if (exhausted) {
              const amount = yield* BudgetTopOff.request
              if (Option.isSome(amount)) {
                yield* budget.add(amount.value)
                continue
              }
            }
            const report = Report.fromEvaluation(evaluation)
            return report === undefined ? {} : { report }
          }
        },
        Effect.provide(TraitsNodeServices.layer),
        (effect) => semaphore.withPermit(effect)
      )
    }
  })
)
