import { Array, Effect, Option, pipe, Result, String } from "effect"

import type { InputRange } from "../Input/InputRange.ts"
import type { InputSource } from "../Input/InputSource.ts"
import type { StorageError } from "../StorageError.ts"
import * as ResolvedTrait from "../TraitSelection/ResolvedTrait.ts"
import type { TraitSelectionId } from "../TraitSelection/TraitSelectionId.ts"
import type { Probability } from "../util/Probability.ts"
import * as Budget from "./Budget.ts"
import * as GritQL from "./GritQL.ts"
import { FileReport, Report } from "./Report.ts"
import { candidatesOf, checkFile } from "./TraitCheck.ts"
import { addUsage, noUsage } from "./Usage.ts"

export type { Budget } from "./Budget.ts"
export * from "./Outcome.ts"
export * from "./Report.ts"
export { checkInput, TraitCheck, Verdict } from "./TraitCheck.ts"
export { addUsage, noUsage, Usage } from "./Usage.ts"
export { FoundCache, foundCacheOf, GritQLEngine, GritQLError } from "./GritQL.ts"
export type { Found, GritQLEngineService, GritQLFile } from "./GritQL.ts"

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

// The files the GritQL engine is handed at once: enough that starting it is a small part of its work, few enough that their text need not all be held at once.
const filesPerFind = 500

/** Has the GritQL engine check the files against the traits' patterns many at a time, before any file is checked on its own, which then recalls what was found. A file that has changed by then is simply checked again. */
const findAhead = Effect.fnUntraced(function* (files: Files, patterns: ReadonlyArray<GritQL.PatternCandidate>) {
  const trusted = Array.filter(patterns, ({ untrusted }) => Option.isNone(untrusted))
  if (!Array.isReadonlyArrayNonEmpty(trusted)) {
    return
  }
  const listed = yield* files.paths
  const paths = Array.filter(listed, (path) => Array.some(trusted, ({ checksFile }) => checksFile(path)))
  yield* Effect.forEach(
    Array.chunksOf(paths, filesPerFind),
    Effect.fnUntraced(function* (chunk) {
      const read = yield* Effect.forEach(
        chunk,
        (path) =>
          Effect.map(
            files.read(path),
            Option.map(({ text }) => ({ path, text }))
          ),
        {
          concurrency: filesAtOnce
        }
      )
      yield* GritQL.findAhead(trusted, Array.getSomes(read))
    }),
    { concurrency: 1, discard: true }
  )
})

/** Runs traits against every one of the files: the traits the selections refer to, or those of the selection with the ID default when none is named. The files are listed and read as the run goes, and each is divided into segments as the segmentation says. A trait with a GritQL check is checked by the engine alone, and never put to the model. What the model leaves unanswered is recorded in the report rather than failing the run. */
export const run = Effect.fn("TraitRun.run")(function* <R = never>(options: {
  readonly files: Files
  /** How the files are divided into the segments that are checked on their own, got ready anew by each run so that it goes by the rules and the files as they are then. Every file is checked whole when omitted. */
  readonly segmentation?: Effect.Effect<Segmentation, StorageError, R> | undefined
  readonly selections: ReadonlyArray<TraitSelectionId>
  /** The probability, from 0 to 1, at or above which a trait applies to what is checked, and below which its assertion counts as violated. */
  readonly threshold: Probability
  /** What the run may cost before it asks nothing more; no limit when omitted. Once what the responses report has reached it, what is left is unanswered, and a later run picks up from the answers this one was given. */
  readonly stopAfter?: Budget.Budget | undefined
}) {
  const { files, threshold } = options
  const segment = options.segmentation === undefined ? whole : yield* options.segmentation
  const spending = options.stopAfter === undefined ? undefined : yield* Budget.spendingOf(options.stopAfter)
  const traits = yield* ResolvedTrait.fromSelections(options.selections)
  // Worked out once for the run, since every file is checked against the same traits.
  const candidates = yield* candidatesOf(traits)
  const found = yield* GritQL.remembering
  const patterns = yield* GritQL.candidatesOf(traits).pipe(Effect.provideService(GritQL.FoundCache, found))
  yield* findAhead(files, patterns).pipe(Effect.provideService(GritQL.FoundCache, found))
  const paths = yield* files.paths
  const results = yield* Effect.forEach(
    paths,
    Effect.fnUntraced(function* (file) {
      const source = yield* files.read(file)
      if (Option.isNone(source) || String.isEmpty(String.trim(source.value.text))) {
        return Result.fail(file)
      }
      const segments = segment(file, source.value.text)
      yield* Effect.logDebug(`${file}: ${segments.length} segment(s) to check.`)
      const { checks, usage } = yield* checkFile({
        candidates,
        patterns,
        file,
        source: source.value,
        segments,
        root: files.root,
        threshold
      })
      return Result.succeed({ report: FileReport.make({ file, checks }), usage })
    }),
    { concurrency: filesAtOnce }
  ).pipe(Effect.provideService(Budget.CurrentSpending, spending), Effect.provideService(GritQL.FoundCache, found))
  const [checked, skipped] = Array.partition(results, (result) => result)
  return Report.make({
    threshold,
    traits: pipe(
      traits,
      Array.filter(({ trait }) => trait.assertion !== undefined || trait.check !== undefined),
      Array.map(({ reference }) => reference)
    ),
    files: Array.map(checked, ({ report }) => report),
    skipped,
    usage: Array.reduce(checked, noUsage, (total, { usage }) => addUsage(total, usage))
  })
})
