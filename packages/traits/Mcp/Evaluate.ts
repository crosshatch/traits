import { Effect, FileSystem, Path, Schema as S, String } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { HttpClient } from "effect/http"

import * as Evaluation from "../Evaluation/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { InputResolver } from "../Input/index.ts"
import * as Preflight from "../Preflight/index.ts"
import * as Report from "../Report/index.ts"
import { TraitResolver } from "../Trait/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import { BudgetInit } from "./Elicitations/BudgetInit.ts"

export type EvaluateResult = typeof EvaluateResult.Type
export const EvaluateResult = S.Struct({
  report: Report.Report.annotateKey({
    description:
      "The violations, with the guidance of each violated trait, and the checks that could not finish. Omitted when nothing needs attention."
  }).pipe(S.optionalKey)
})

export const Evaluate = Tool.make("evaluate", {
  description: String.stripMargin(`
  | Call this tool whenever a project file or directory changes, or a command runs that may have changed one, including your own fixes. If unsure whether anything changed, call it.
  | Checks files against traits, the project's conventions. Results are cached per file, so repeat calls are cheap. It takes no arguments. The first call of a session asks the user for a spending budget; if they decline, nothing is evaluated.
  | Returns { report }, with report omitted when nothing is violated and every check finished. Otherwise it lists each file's violations and incomplete checks, plus guidance for each violated trait. adherence is the probability that the assertion holds; near the threshold it may be a false positive, so verify before editing. Incomplete checks are informational: never edit on their basis.
  | A failure is not a clean check. Its message says how to fix the setup; fix it, then call again.
  `),
  success: EvaluateResult,
  failure: S.ErrorInstance(),
  dependencies: [
    TraitResolver,
    InputResolver,
    TraitsLock.TraitsLockStore,
    GitRoot,
    FileSystem.FileSystem,
    Path.Path,
    Digest.Digest,
    HttpClient.HttpClient,
    BudgetInit,
    McpSchema.McpServerClient
  ]
})
  .annotate(Tool.Title, "Evaluate Traits")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Evaluate)

export const layer = toolkit.toLayer({
  evaluate: Effect.fn("Mcp.evaluate", { root: true })(function* () {
    const budget = yield* yield* BudgetInit
    const evaluation = yield* Evaluation.evaluate({ budget })
    const report = Report.fromEvaluation(evaluation)
    return report === undefined ? {} : { report }
  }, Effect.provide(Preflight.layer))
})
