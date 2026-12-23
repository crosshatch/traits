import { Array, Effect, FileSystem, Layer, Path, Record, Schema as S, String } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { HttpClient } from "effect/http"
import { ChildProcessSpawner } from "effect/process"

import * as Agent from "../Agent/index.ts"
import { AllowanceError, AllowanceStore } from "../Allowance/index.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import { checkFromFs } from "../Check/index.ts"
import { DatabaseError } from "../Database/index.ts"
import { DecisionModelError } from "../Decision/DecisionModelError.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { InputResolutionError } from "../Input/index.ts"
import * as Preflight from "../Preflight/index.ts"
import * as Report from "../Report/index.ts"
import { Findings } from "../Review/index.ts"
import { FileAccessError, WorkspacePath } from "../schema/index.ts"
import { SegmentationError } from "../Segmentation/SegmentationError.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { TraitGuidance, TraitResolutionError } from "../Trait/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import { ProcessError } from "../util/ProcessUtil.ts"
import { AllowanceOutcome, AllowancePrompts } from "./AllowancePrompts.ts"

export type CheckReply = typeof CheckReply.Type
export const CheckReply = S.Struct({
  warning: S.String.pipe(S.optionalKey),
  prompt: AllowanceOutcome.cases.InputRequired.pipe(S.optionalKey),
  report: S.Struct({
    files: Report.ReviewInput.fields.files,
    guidance: Report.Report.fields.guidance,
    inconclusive: S.Record(WorkspacePath, Report.Inconclusive).check(S.isMinProperties(1)).pipe(S.optionalKey),
    findings: S.NonEmptyArray(Report.Finding.Finding).pipe(S.optionalKey)
  })
    .annotateKey({
      description:
        "The violations, with the guidance of each violated trait, unfinished checks and inconclusive subject or assertion scores. Verbose reports also include every assessed segment in findings. Findings and inconclusive segments carry probabilities in scores.applicability and scores.adherence."
    })
    .pipe(S.optionalKey)
})

/** The services the tool needs from the server, besides the client that calls it. */
export const dependencies = [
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
]

export const Check = Tool.make("check", {
  description: String.stripMargin(`
  | Call this tool whenever a project file or directory changes, or a command runs that may have changed one, including your own fixes. If unsure whether anything changed, call it. Investigate every newly reported violation, including metatrait findings in existing traits. A violation says that something within its location breaches the trait, or something in the file when it has no location. Verify each against all of that source and its trait. Fix confirmed violations with minimal behavior-preserving edits. Use evolve for authorized trait changes and preserve scope and exceptions. Never weaken a trait to silence a finding.
  | Checks files against traits, the project's conventions. Results are cached per file except for traits with preludes, which gather fresh evidence on each check. Set verbose to true for all assessed segments and trait guidance. Use inspect to query the latest successful check without rerunning it. The first check that needs a prelude or a model request asks the user for a weekly USD allowance shared across worktrees. When more work needs funding, the user is asked to top it off. If they decline either prompt, unfunded checks are incomplete and paid tools are hidden across worktrees until explicitly resumed. Tell the user they can ask to resume Traits. If prompt is returned, follow its instructions and submit the explicit answer via setAllowance.
  | Returns { report }, with report omitted by default when there are no violations, incomplete checks or inconclusive matches. In verbose mode report.findings includes scores and verdicts. Dismissed findings already pass. It lists each file's violations and incomplete checks, plus guidance for each violated trait.
  | Trait references and keys in guidance and inconclusive are workspace-relative trait file paths. report.inconclusive groups uncertain scores by trait. Each group lists every inconclusive segment in the order checked in its segments array. Check the source against the subject for reason "applicability" or the assertion for "adherence". If the wording is ambiguous, propose a trait revision with concrete examples. Never fix source or dismiss based on these matches alone.
  | Adherence is the probability that the assertion holds given that the subject applies. Violations fall below the lower cutoff. Incomplete checks are informational: never edit on their basis. The next call retries incomplete checks. For RateLimitError, wait retryAfterSeconds when provided. If the provider rejected the input or schema, address the cause before retrying. If any remain when you report your work, tell the user which and why.
  | Before rechecking, call dismiss once for all verified false positives with dismissible set to true. A dismissal passes the finding's whole location, or the whole file when it has none, so first confirm that nothing there violates the trait. Give each ID and concrete evidence. Check for rejections. IDs expire on acceptance or the next successful check.
  | After fixes or dismissals, check again. Repeat for newly surfaced violations until no actionable findings remain. If blocked, report the unresolved findings and the specific blocker. Do not retry unchanged inputs without a reason.
  | A failure is not a clean check. Its message says how to fix the setup, or what only the user can fix, such as credentials or credits with the model's provider. Fix what you can, tell the user what you cannot, then call again.
  `),
  parameters: S.Struct({ verbose: S.Boolean.pipe(S.optionalKey) }),
  success: CheckReply,
  failure: S.Union([
    AllowanceError,
    DatabaseError,
    DecisionModelError,
    FileAccessError,
    Preflight.PreflightError,
    ProcessError,
    InputResolutionError,
    SegmentationError,
    TraitResolutionError
  ]),
  dependencies: [...dependencies, McpSchema.McpServerClient]
})
  .annotate(Tool.Title, "Check Traits")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Check)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const findings = yield* Findings.Findings
    const prompts = yield* AllowancePrompts
    return {
      check: Effect.fn("Mcp.check")(
        function* ({ verbose = false }) {
          const client = yield* McpSchema.McpServerClient
          const checkResult = yield* checkFromFs.pipe(
            Effect.updateService(AllowanceStore.AllowanceStore, (store) => ({
              ...store,
              assertAvailable: Effect.provideService(prompts.ensureAvailable, McpSchema.McpServerClient, client)
            }))
          )
          const full = yield* findings.publish(checkResult)
          const { warning } = yield* AllowanceStore.AllowanceStore.use((store) => store.status)
          const warnings = warning === undefined ? {} : { warning }
          if (full === undefined || (!verbose && !Report.needsAttention(full))) return warnings
          const prompt = yield* prompts.pending
          const inconclusive = Report.inconclusive(full)
          const review = Report.forReview(full)
          const guidance = verbose
            ? Record.fromIterableWith(checkResult.traits, ({ pin, content }) => [pin.path, TraitGuidance.make(content)])
            : review.guidance
          return {
            ...warnings,
            ...(prompt && { prompt }),
            report: {
              files: review.files,
              guidance,
              ...(inconclusive && { inconclusive }),
              ...(verbose && Array.isReadonlyArrayNonEmpty(full.findings) && { findings: full.findings })
            }
          }
        },
        Effect.provide(Agent.layer.pipe(Layer.provideMerge(Preflight.layer)))
      )
    }
  })
)
