import { Array, Effect, FileSystem, Path, Record, Schema as S, String } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { HttpClient } from "effect/http"
import { ChildProcessSpawner } from "effect/process"

import * as Acquisition from "../Acquisition/index.ts"
import { AllowanceError, AllowanceStore } from "../Allowance/index.ts"
import {
  check,
  CheckSelection,
  hasUnfunded,
  IncompleteComparisons,
  oversizedNotice,
  UnmatchedTraitSelectionError
} from "../Check/index.ts"
import { Database, DatabaseError, DatabaseProvider } from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { InputResolutionError } from "../Input/index.ts"
import * as Preflight from "../Preflight/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { ProviderError } from "../Provider/index.ts"
import * as Report from "../Report/index.ts"
import { Findings } from "../Review/index.ts"
import { FileAccessError, GlobPatterns, WorkspacePath } from "../schema/index.ts"
import { SegmentationError } from "../Segmentation/SegmentationError.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { Tension } from "../Tension/Tension.ts"
import { TraitGuidance, TraitResolutionError } from "../Trait/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import { ProcessError } from "../util/ProcessUtil.ts"

/** The check tool's result: the report when there is something to act on, with any warning. */
export type CheckReply = typeof CheckReply.Type
export const CheckReply = S.Struct({
  warning: S.String.pipe(S.optionalKey),
  report: S.Struct({
    files: Report.ReviewInput.ReviewInput.fields.files,
    guidance: Report.Report.fields.guidance,
    incompleteComparisons: IncompleteComparisons.pipe(S.optionalKey),
    contradictions: S.NonEmptyArray(Tension).pipe(S.optionalKey),
    uncertain: S.Record(WorkspacePath, Report.Uncertain.Uncertain).check(S.isMinProperties(1)).pipe(S.optionalKey),
    findings: S.NonEmptyArray(Report.Finding.Finding).pipe(S.optionalKey)
  })
    .annotateKey({
      description:
        "The suspicions, with the guidance of each trait they violate, unfinished checks, contradicting traits and uncertain subject or assertion scores. Verbose reports also include every assessed segment in findings. Findings and uncertain segments carry probabilities in scores.applicability and scores.conformance."
    })
    .pipe(S.optionalKey)
})

/** What a check's reply says when the weekly allowance ran out before every check was paid for. */
export const unfundedNotice =
  "The weekly allowance is used up, so some checks are incomplete. Tell the user once. It frees up as spending from the last seven days ages out, or they can name a higher weekly amount for setAllowance."

/** What a narrowed check's reply says, so that a pass is not read as a pass of the whole project. */
export const narrowedNotice =
  "This check was narrowed and says nothing about the other files and traits. Finish with a check that gives neither files nor traits."

/** What follows the files left unchecked for their size, so that the user decides what becomes of each. */
export const oversizedInstruction =
  "Ask the user which to do for each and edit traits.json only as they answer. Naming a file in files does not check it."

/** The services the tool needs from the server, besides the client that calls it. */
export const dependencies = [
  Database,
  DatabaseProvider,
  GitRoot,
  FileSystem.FileSystem,
  Path.Path,
  ChildProcessSpawner.ChildProcessSpawner,
  Digest.Digest,
  HttpClient.HttpClient,
  TraitsSession.TraitsSession,
  Segmenter,
  ProjectLock.ProjectLock
]

export const Check = Tool.make("check", {
  description: String.stripMargin(`
  | Call this tool whenever a project file or directory changes, or a command runs that may have changed one, including your own fixes. If unsure whether anything changed, call it. Investigate every newly reported suspicion, including metatrait findings in existing traits. A suspicion says that something within its location may violate the trait, or something in the file when it has no location. Verify each against all of that source and its trait. Fix confirmed violations with minimal behavior-preserving edits. Use evolve for authorized trait changes and preserve scope and exceptions. Never weaken a trait to silence a finding.
  | Checks files against traits, the project's conventions. Results are cached per file except for traits with preludes, which gather fresh evidence on each check. Set verbose to true for all assessed segments and trait guidance. Use inspect to query the latest successful check without rerunning it. Preludes and model requests draw on a weekly USD allowance shared across worktrees. When it is used up, the checks it could not pay for are incomplete and warning says so.
  | Give files or traits to narrow one check to some of the files and some of the traits the project selects: workspace-relative paths or globs, where a directory stands for everything under it. Use them to iterate on one trait or one area. Unchanged files cost nothing to recheck, so narrowing saves little otherwise, and a narrowed check says nothing about the rest: finish with a check that gives neither. A traits pattern that matches no trait file fails.
  | Returns { report }, with report omitted by default when there are no suspicions, incomplete checks, contradictions or uncertain matches. In verbose mode each entry in report.findings includes scores and a verdict whose _tag identifies the outcome. Dismissed findings already pass. It lists each file's suspicions and incomplete checks, plus guidance for each trait they violate.
  | A file over 256 KiB is not checked unless oversized in traits.json covers it, even when files names it. warning lists each one skipped. Ask the user whether to add it to oversized, which checks all of it, or to exclude, and never decide for them.
  | report.incompleteComparisons counts unanswered trait pairs. Report this as an incomplete check even if files is empty.
  | report.contradictions lists pairs of traits that contradict each other, so no file can satisfy both. Those traits are not checked until the contradiction is resolved, and guidance includes both traits of each pair. Do not edit source for them. Resolve each contradiction first: propose revising, merging or narrowing the traits with proposeTraits, or keep both if the user says they do not conflict. Then check again.
  | Trait references and keys in guidance and uncertain are workspace-relative trait file paths. report.uncertain groups uncertain scores by trait. Each group lists every uncertain segment in the order checked in its segments array. Check the source against the subject for reason "applicability" or the assertion for "conformance". If the wording is ambiguous, propose a trait revision with concrete examples. Never fix source or dismiss based on these matches alone.
  | Conformance is the probability that the assertion holds given that the subject applies. Suspicions fall below the lower cutoff. Incomplete checks are informational: never edit on their basis. The next call retries incomplete checks. For RateLimitError, wait retryAfterSeconds when provided. If the provider rejected the input or schema, address the cause before retrying. If any remain when you report your work, tell the user which and why.
  | Before rechecking, call dismiss once for all verified false positives with dismissible set to true. IDs expire on acceptance or the next successful check.
  | After fixes or dismissals, check again. Repeat for newly surfaced suspicions until no actionable findings remain. If blocked, report the unsettled findings and the specific blocker. Do not retry unchanged inputs without a reason.
  | A failure is not a clean check. Its message says how to fix the setup, or what only the user can fix, such as credentials or credits with the model's provider. Fix what you can, tell the user what you cannot, then call again.
  `),
  parameters: S.Struct({
    verbose: S.Boolean.annotateKey({
      description:
        "Whether the report includes every assessed segment with its scores and verdict, and guidance for every trait."
    }).pipe(S.optionalKey),
    files: GlobPatterns.GlobPatterns.annotateKey({
      description:
        "Workspace-relative paths or globs that narrow the check to the selected files they match. Every selected file is checked when omitted."
    }).pipe(S.optionalKey),
    traits: GlobPatterns.GlobPatterns.annotateKey({
      description:
        "Workspace-relative paths or globs that narrow the check to the trait files they match. Every trait is checked against when omitted."
    }).pipe(S.optionalKey)
  }),
  success: CheckReply,
  failure: S.Union([
    AllowanceError,
    DatabaseError,
    ProviderError,
    FileAccessError,
    Preflight.PreflightError,
    ProcessError,
    InputResolutionError,
    SegmentationError,
    TraitResolutionError,
    UnmatchedTraitSelectionError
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
    return {
      check: Effect.fn("Mcp.check")(function* ({ verbose = false, files, traits }) {
        const { removed } = yield* Acquisition.survey()
        const selection = {
          ...(files && { files: Array.ensure(files) }),
          ...(traits && { traits: Array.ensure(traits) })
        }
        const checkResult = yield* check.pipe(
          Effect.provideService(CheckSelection, selection),
          Effect.catchReason("AllowanceError", "Exhausted", (_, error) =>
            Effect.andThen(AllowanceStore.assertSet, error)
          )
        )
        if (hasUnfunded(checkResult)) {
          yield* AllowanceStore.assertSet
        }
        const obsolete = Array.isReadonlyArrayNonEmpty(removed)
          ? [
              `traits-lock.json holds rulings that no longer apply, about traits that are gone or are now the project's own: ${Array.join(removed, ", ")}. Call acquire to drop them, then tell the user to commit traits-lock.json.`
            ]
          : []
        const narrowed = files === undefined && traits === undefined ? undefined : selection
        const full = yield* findings.publish(checkResult, narrowed)
        const { warning: spending } = yield* AllowanceStore.status
        const skipped = oversizedNotice(checkResult)
        const notices = [
          ...(spending === undefined ? [] : [spending]),
          ...(hasUnfunded(checkResult) ? [unfundedNotice] : []),
          ...(skipped === undefined ? [] : [`${skipped} ${oversizedInstruction}`]),
          ...obsolete,
          ...(narrowed === undefined ? [] : [narrowedNotice])
        ]
        const warnings = Array.isArrayNonEmpty(notices) ? { warning: Array.join(notices, " ") } : {}
        if (full === undefined || (!verbose && !Report.needsAttention(full))) {
          return warnings
        }
        const uncertain = Report.Uncertain.fromReport(full)
        const review = Report.ReviewInput.fromReport(full)
        return {
          ...warnings,
          report: {
            files: review.files,
            guidance: verbose
              ? Record.fromIterableWith(checkResult.context.traits, (trait) => [
                  trait.pin.path,
                  TraitGuidance.make(trait.content)
                ])
              : review.guidance,
            ...(full.incompleteComparisons && { incompleteComparisons: full.incompleteComparisons }),
            ...(full.contradictions && { contradictions: full.contradictions }),
            ...(uncertain && { uncertain }),
            ...(verbose && Array.isReadonlyArrayNonEmpty(full.findings) && { findings: full.findings })
          }
        }
      }, Effect.provide(Preflight.layerAgent))
    }
  })
)
