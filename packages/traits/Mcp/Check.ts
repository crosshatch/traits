import { pipe } from "effect"
import * as McpSchema from "effect/ai/McpSchema"
import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as HttpClient from "effect/http/HttpClient"
import * as Path from "effect/Path"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as String from "effect/String"

import * as Acquisition from "../Acquisition/index.ts"
import {
  check,
  CheckSelection,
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
import * as JsonString from "../util/JsonString.ts"
import { ProcessError } from "../util/ProcessUtil.ts"

const UncertainByTrait = S.Record(WorkspacePath, Report.Uncertain.Uncertain)

/** The check tool's result: the report when there is something to act on, with any warning. */
export type CheckReply = typeof CheckReply.Type
export const CheckReply = S.Struct({
  warning: S.String.pipe(S.optionalKey),
  next: S.NonEmptyArray(S.String)
    .annotateKey({
      description: "The steps that the report's suspicions, contradictions and incomplete checks call for."
    })
    .pipe(S.optionalKey),
  report: S.Struct({
    files: Report.ReviewInput.ReviewInput.fields.files,
    guidance: Report.Report.fields.guidance,
    incompleteComparisons: IncompleteComparisons.pipe(S.optionalKey),
    contradictions: S.NonEmptyArray(Tension).pipe(S.optionalKey),
    uncertain: UncertainByTrait.check(S.isMinProperties(1)).pipe(S.optionalKey),
    findings: S.NonEmptyArray(Report.Finding.Finding).pipe(S.optionalKey)
  })
    .annotateKey({
      description:
        "The suspicions, with the guidance of each trait they violate, unfinished checks, contradicting traits and uncertain subject or assertion scores. Verbose reports also include every assessed segment in findings. Findings and uncertain segments carry probabilities in scores.applicability and scores.conformance."
    })
    .pipe(S.optionalKey)
})

/** The steps a reply gives for the results that call for one, so that the agent need not recall the tool description. Uncertain matches call for none. */
export const nextSteps = {
  contradictions:
    "Contradictions: do not edit source for them. Propose a change to the traits with proposeTraits, or keep both if the user says they do not conflict.",
  suspicions:
    "Suspicions: verify each against its source and trait. Fix confirmed violations, dismiss verified false positives, then call check again.",
  incomplete: "Incomplete checks: when you report your work, tell the user which remain and why."
}

/** What a narrowed check's reply says, so that a pass is not read as a pass of the whole project. */
export const narrowedNotice =
  "This check was narrowed and says nothing about the other files and traits. Finish with a check that gives neither files nor traits."

/** How many characters of files, guidance and uncertain matches a reply carries unless verbose. Clients withhold a longer reply or cut its middle. */
export const reportBudget = 32_000

/** What a reply says when its report is cut to the budget, so that a short report is not read as the whole one. */
export const cutNotice = (listed: number, total: number) =>
  listed === total
    ? "The report leaves out its uncertain matches to stay short. Use inspect for them."
    : `The report is too long to return whole: it lists ${listed} of ${total} files, the most certain suspicions first, and no uncertain matches. Use inspect for the rest.`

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
  | Call this tool whenever a project file or directory changes, or a command runs that may have changed one, including your own fixes.
  | Checks files against traits, the project's conventions. Results are cached per file except for traits with preludes, which gather fresh evidence on each check. Set verbose to true for all assessed segments and trait guidance. Use inspect to query the latest successful check without rerunning it.
  | Returns { warning, next, report }, with report omitted by default when there are no suspicions, incomplete checks, contradictions or uncertain matches. next gives the steps that suspicions, contradictions and incomplete checks call for. The report lists each file's suspicions and incomplete checks, plus guidance for each trait they violate. A suspicion says that something within its location may violate the trait, or something in the file when it has no location. One in a trait file is a metatrait finding. In verbose mode each entry in report.findings includes scores and a verdict whose _tag identifies the outcome. Dismissed findings already pass. A report too long to return whole lists the most certain suspicions, and warning says what it leaves out.
  | Give files or traits to narrow one check to some of the files and some of the traits the project selects: workspace-relative paths or globs, where a directory stands for everything under it. Use them to iterate on one trait or one area. A narrowed check says nothing about the rest: finish with a check that gives neither. A traits pattern that matches no trait file fails.
  | A file over 128 KiB is not checked unless oversized in traits.json covers it, even when files names it. warning lists each one skipped.
  | report.incompleteComparisons counts unanswered trait pairs, which are incomplete checks too, even if files is empty.
  | report.contradictions lists pairs of traits that contradict each other. Those traits are not checked until the contradiction is resolved, and guidance includes both traits of each pair.
  | Trait references and keys in guidance and uncertain are workspace-relative trait file paths. report.uncertain groups uncertain scores by trait. Each group lists every uncertain segment in the order checked in its segments array, with reason "applicability" when the subject is in doubt or "conformance" when the assertion is. An uncertain match is not a suspicion and is no basis for a fix or a dismissal.
  | Conformance is the probability that the assertion holds given that the subject applies. Suspicions fall below the lower cutoff. Incomplete checks are informational, and the next call retries them.
  | Finding IDs expire when dismiss accepts them or the next check succeeds.
  | A failure is not a clean check. Its message says how to fix the setup, or what only the user can fix, such as credentials or credits with the model's provider.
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
        const checkResult = yield* check.pipe(Effect.provideService(CheckSelection, selection))
        const obsolete = Array.isReadonlyArrayNonEmpty(removed)
          ? [
              `traits-lock.json holds rulings that no longer apply, about traits that are gone or are now the project's own: ${Array.join(removed, ", ")}. Call acquire to drop them.`
            ]
          : []
        const narrowed = files === undefined && traits === undefined ? undefined : selection
        const full = yield* findings.publish(checkResult, narrowed)
        const skipped = oversizedNotice(checkResult)
        const notices = [
          ...(skipped === undefined ? [] : [`${skipped} ${oversizedInstruction}`]),
          ...obsolete,
          ...(narrowed === undefined ? [] : [narrowedNotice])
        ]
        const warn = (notices: ReadonlyArray<string>) =>
          Array.isReadonlyArrayNonEmpty(notices) ? { warning: Array.join(notices, " ") } : {}
        if (full === undefined || (!verbose && !Report.needsAttention(full))) {
          return warn(notices)
        }
        const whole = Report.ReviewInput.fromReport(full)
        const { review, spare } = verbose
          ? { review: whole, spare: 0 }
          : yield* Report.ReviewInput.fit(whole, reportBudget)
        const doubts = Report.Uncertain.fromReport(full)
        const fits =
          verbose || (doubts !== undefined && (yield* pipe(doubts, JsonString.size(UncertainByTrait))) <= spare)
        const uncertain = fits ? doubts : undefined
        const cut = uncertain !== doubts || review.files.length !== whole.files.length
        const next = [
          ...(full.contradictions === undefined ? [] : [nextSteps.contradictions]),
          ...(Report.hasSuspicions(full) ? [nextSteps.suspicions] : []),
          ...(Report.hasIncomplete(full) ? [nextSteps.incomplete] : [])
        ]
        return {
          ...warn(cut ? [...notices, cutNotice(review.files.length, whole.files.length)] : notices),
          ...(Array.isArrayNonEmpty(next) && { next }),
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
