import { Array, Effect, FileSystem, Path, Record, Schema as S, String } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { HttpClient } from "effect/http"
import { ChildProcessSpawner } from "effect/process"

import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import * as Evaluation from "../Evaluation/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Report from "../Report/index.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { TraitGuidance, TraitName } from "../Trait/index.ts"
import * as TraitsNodeServices from "../TraitsNodeServices.ts"
import * as TraitsSession from "../TraitsSession.ts"
import { AllowancePrompts } from "./AllowancePrompts.ts"
import { Findings } from "./Findings.ts"

export type EvaluateResult = typeof EvaluateResult.Type
export const EvaluateResult = S.Struct({
  report: S.Struct({
    files: Report.ReviewInput.fields.files,
    guidance: Report.Report.fields.guidance,
    inconclusive: S.Record(TraitName, Report.Inconclusive).check(S.isMinProperties(1)).pipe(S.optionalKey),
    findings: S.NonEmptyArray(Report.Finding).pipe(S.optionalKey)
  })
    .annotateKey({
      description:
        "The violations, with the guidance of each violated trait, unfinished checks and inconclusive subject or assertion scores. Verbose reports also include every assessed segment in findings. Findings and inconclusive segments carry probabilities in scores.applicability and scores.adherence."
    })
    .pipe(S.optionalKey)
})

/** The services the tool needs from the server, besides the client that calls it. */
export const services = [
  AssessmentStore.AssessmentStore,
  GitRoot,
  FileSystem.FileSystem,
  Path.Path,
  ChildProcessSpawner.ChildProcessSpawner,
  Digest.Digest,
  HttpClient.HttpClient,
  AllowanceStore.AllowanceStore,
  TraitsSession.TraitsSession,
  Segmenter
] as const

export const Evaluate = Tool.make("evaluate", {
  description: String.stripMargin(`
  | Call this tool whenever a project file or directory changes, or a command runs that may have changed one, including your own fixes. If unsure whether anything changed, call it.
  | Checks files against traits, the project's conventions. Results are cached per file except for traits with preludes, which gather fresh evidence on each evaluation. Set verbose to true for all assessed segments and trait guidance. Use inspect to query the latest successful evaluation without rerunning it. The first check that needs a prelude or a model request asks the user for a weekly token allowance shared across worktrees. When more work needs funding, the user is asked to top it off. If they decline either prompt, unfunded checks are incomplete and automatic prompts stop for this server session. Keep evaluating for cached results. Tell the user they can ask to resume Traits. Never call requestAllowance unless they explicitly ask.
  | Returns { report }, with report omitted by default when there are no violations, incomplete checks or inconclusive matches. In verbose mode report.findings includes scores and verdicts. Dismissed findings already pass. It lists each file's violations and incomplete checks, plus guidance for each violated trait.
  | report.inconclusive groups uncertain scores by trait. Each group lists every inconclusive segment in evaluation order in its segments array. Check the source against the subject for reason "applicability" or the assertion for "adherence". If the wording is ambiguous, propose a trait revision with concrete examples. Never fix source or dismiss based on these matches alone.
  | Adherence is the probability that the assertion holds given that the subject applies. Violations fall below the lower cutoff. Verify them before editing. Incomplete checks are informational: never edit on their basis. The next call retries incomplete checks. For RateLimitError, wait retryAfterSeconds when provided. If the provider rejected the input or schema, address the cause before retrying. If any remain when you report your work, tell the user which and why.
  | Call dismiss once with all verified false positives where dismissible is true, giving each finding’s id and reason. IDs expire when accepted or on the next successful evaluation.
  | A failure is not a clean check. Its message says how to fix the setup, or what only the user can fix, such as credentials or credits with the model's provider. Fix what you can, tell the user what you cannot, then call again.
  `),
  parameters: S.Struct({ verbose: S.Boolean.pipe(S.optionalKey) }),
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
    const findings = yield* Findings
    const prompts = yield* AllowancePrompts
    return {
      evaluate: Effect.fn("Mcp.evaluate")(function* ({ verbose = false }) {
        const client = yield* McpSchema.McpServerClient
        const assertAvailable = prompts.ensureAvailable.pipe(Effect.provideService(McpSchema.McpServerClient, client))
        const evaluation = yield* Evaluation.evaluateFromFs().pipe(
          Effect.updateService(AllowanceStore.AllowanceStore, (allowance) => ({ ...allowance, assertAvailable }))
        )
        const full = yield* findings.publish(evaluation)
        if (full === undefined || (!verbose && !Report.needsAttention(full))) return {}
        const inconclusive = Report.inconclusive(full)
        const review = Report.forReview(full)
        const guidance = verbose
          ? Record.fromIterableWith(evaluation.traits, ({ content }) => [content.name, TraitGuidance.make(content)])
          : review.guidance
        return {
          report: {
            files: review.files,
            guidance,
            ...(inconclusive !== undefined && { inconclusive }),
            ...(verbose && Array.isReadonlyArrayNonEmpty(full.findings) && { findings: full.findings })
          }
        }
      }, Effect.provide(TraitsNodeServices.layer))
    }
  })
)
