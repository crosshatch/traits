import { Array, Effect, Option, pipe, Result, String } from "effect"

import type { InputRange } from "../Input/InputRange.ts"
import type { InputSource } from "../Input/InputSource.ts"
import type { StorageError } from "../StorageError.ts"
import * as ResolvedTrait from "../TraitSelection/ResolvedTrait.ts"
import type { TraitSelectionId } from "../TraitSelection/TraitSelectionId.ts"
import type { Probability } from "../util/Probability.ts"
import * as Budget from "./Budget.ts"
import * as PatternFinding from "./PatternFinding.ts"
import { FileReport, needsAttention, Report } from "./Report.ts"
import { addTotals, candidatesOf, checkFile, noTotals, type Totals, type TraitCheck } from "./TraitCheck.ts"
import { addUsage, noUsage } from "./Usage.ts"

export type { Budget } from "./Budget.ts"
export * from "./Outcome.ts"
export * from "./PatternEngine.ts"
export * from "./Report.ts"
export { checkInput, type Totals, TraitCheck, Verdict } from "./TraitCheck.ts"
export { addUsage, noUsage, Usage } from "./Usage.ts"

/** The files a run checks. They are listed and read by each run, not handed over already loaded, so a run sees them as they are when it reaches them. Hosts supply where they come from. */
export interface Files {
  /** The URL of the workspace root, which the locations shown to the model are made relative to. */
  readonly root: URL
  /** The paths of the files to check, relative to the workspace root, in order. */
  readonly paths: Effect.Effect<ReadonlyArray<string>, StorageError>
  /** The file's location and current text, or none when it holds no text to check, such as a binary file or one that no longer exists. */
  readonly read: (path: string) => Effect.Effect<Option.Option<InputSource>, StorageError>
}

/** How a run's files are divided into the segments that are checked on their own: given a file's path, relative to the workspace root, and its text, the ranges of the text, in ascending order without overlap. A file that is not divided has one range, its whole text. */
export type Segmentation = (file: string, text: string) => ReadonlyArray<InputRange>

const whole: Segmentation = (_, text) => [{ start: 0, end: text.length }]

// A few files at a time, each a few of its segments at a time, keeps the provider's rate limits in reach.
const filesAtOnce = 4

/** What a run is given: the files, how they are divided, the traits to run against them, and how it judges and limits what it asks. */
export interface RunOptions<R = never> {
  readonly files: Files
  /** How the files are divided into the segments that are checked on their own, got ready anew by each run so that it goes by the rules and the files as they are then. Every file is checked whole when omitted. */
  readonly segmentation?: Effect.Effect<Segmentation, StorageError, R> | undefined
  readonly selections: ReadonlyArray<TraitSelectionId>
  /** The probability, from 0 to 1, at or above which a trait applies to what is checked, and below which its assertion counts as violated. */
  readonly threshold: Probability
  /** What the run may cost before it asks nothing more; no limit when omitted. Once what the responses report has reached it, what is left is unanswered, and a later run picks up from the answers this one was given. */
  readonly stopAfter?: Budget.Budget | undefined
}

/** Runs traits as run does, but its report lists only some of the checks it makes, by default those that need attention, which are all its text shows; every check is counted in the totals that come with it. A check that is not listed is let go of as soon as its segment is checked, so what the run holds grows with what it lists rather than with every trait against every segment. */
export const summarize = Effect.fn("TraitRun.summarize")(function* <R = never>(
  options: RunOptions<R> & {
    /** Which checks the report lists; those that need attention when omitted. */
    readonly keep?: ((check: TraitCheck) => boolean) | undefined
  }
) {
  const { files, threshold } = options
  const keep = options.keep === undefined ? needsAttention : options.keep
  const segment = options.segmentation === undefined ? whole : yield* options.segmentation
  const spending = options.stopAfter === undefined ? undefined : yield* Budget.spendingOf(options.stopAfter)
  const traits = yield* ResolvedTrait.fromSelections(options.selections)
  // Worked out once for the run, since every file is checked against the same traits.
  const candidates = yield* candidatesOf(traits)
  const paths = yield* files.paths
  const patternsOf = (file: string) =>
    pipe(
      candidates,
      Array.filter((candidate) => candidate.matchesFile(file)),
      Array.flatMap(({ patterns }) => patterns ?? []),
      Array.dedupe
    )
  const patterns = pipe(
    candidates,
    Array.flatMap(({ patterns }) => patterns ?? []),
    Array.dedupe
  )
  // Traits' patterns are found in every file before any is checked, so they are found for all the files at once.
  const found = Array.isReadonlyArrayNonEmpty(patterns)
    ? yield* PatternFinding.findAll({ paths, read: files.read, patterns, patternsOf })
    : () => Effect.succeed(new Map())
  const results = yield* Effect.forEach(
    paths,
    Effect.fnUntraced(function* (file) {
      const source = yield* files.read(file)
      if (Option.isNone(source) || String.isEmpty(String.trim(source.value.text))) {
        return Result.fail(file)
      }
      const segments = segment(file, source.value.text)
      yield* Effect.logDebug(`${file}: ${segments.length} segment(s) to check.`)
      const { checks, totals, usage } = yield* checkFile({
        candidates,
        file,
        source: source.value,
        segments,
        root: files.root,
        threshold,
        found: yield* found(file, source.value.text),
        keep
      })
      return Result.succeed({ report: FileReport.make({ file, checks }), totals, usage })
    }),
    { concurrency: filesAtOnce }
  ).pipe(Effect.provideService(Budget.CurrentSpending, spending))
  const [checked, skipped] = Array.partition(results, (result) => result)
  const report = Report.make({
    threshold,
    traits: pipe(
      traits,
      Array.filter(({ trait }) => trait.assertion !== undefined),
      Array.map(({ reference }) => reference)
    ),
    files: Array.map(checked, ({ report }) => report),
    skipped,
    usage: Array.reduce(checked, noUsage, (total, { usage }) => addUsage(total, usage))
  })
  const totals: Totals = Array.reduce(checked, noTotals, (total, { totals }) => addTotals(total, totals))
  return { report, totals }
})

/** Runs traits against every one of the files: the traits the selections refer to, or those of the selection with the ID default when none is named. The files are listed and read as the run goes, and each is divided into segments as the segmentation says. What the model leaves unanswered is recorded in the report rather than failing the run. The report lists every check, so it grows with every trait against every segment; summarize keeps only what needs attention. */
export const run = Effect.fn("TraitRun.run")(function* <R = never>(options: RunOptions<R>) {
  const { report } = yield* summarize({ ...options, keep: () => true })
  return report
})
