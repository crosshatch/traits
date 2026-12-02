import { Array, Clock, Effect, Hash, Option, pipe } from "effect"

import type { InputSource } from "../Input/InputSource.ts"
import type { StorageError } from "../StorageError.ts"
import type { TraitCodePattern } from "../Trait/TraitPattern.ts"
import { PatternEngine, type PatternMatches, type PatternSearch } from "./PatternEngine.ts"
import { screen } from "./PatternScreen.ts"

/** A short name for a text, the same for the same text, which tells whether a file still holds the text its patterns were found in. */
const keyOf = (text: string) => `${text.length}:${Hash.string(text)}`

// Reading files is quick, so many are read at once.
const readsAtOnce = 16

/** Finds the patterns of a run in all of its files before any is checked, so the engine is given every file at once. A pattern is first ruled out, without the engine, in a file it cannot match: one in another language, or one that lacks a word the pattern needs. The engine is given only what is left; with no engine, what is left is not checked, and no file's text is kept past its words. Gives what was found in a file for its text, which is found again, for that file alone, when the file has changed since. */
export const findAll = Effect.fnUntraced(function* (options: {
  readonly paths: ReadonlyArray<string>
  readonly read: (path: string) => Effect.Effect<Option.Option<InputSource>, StorageError>
  /** Every pattern of the run. */
  readonly patterns: ReadonlyArray<TraitCodePattern>
  /** The patterns of the traits that can apply to the file at this path. */
  readonly patternsOf: (file: string) => ReadonlyArray<TraitCodePattern>
}) {
  const engine = yield* PatternEngine
  const started = yield* Clock.currentTimeMillis
  const ruledOut = screen(options.patterns)
  /** The patterns of a file that are not ruled out in its text, which are left to look for. */
  const leftIn = (file: string, text: string) => {
    const out = ruledOut(file, text)
    return Array.filter(options.patternsOf(file), (pattern) => !out.has(pattern))
  }
  /** What is known of the file's patterns before the engine is asked: those not left match nothing, and those left are not checked. */
  const unsearched = (file: string, left: ReadonlyArray<TraitCodePattern>): PatternMatches =>
    new Map(
      pipe(
        options.patternsOf(file),
        Array.filter((pattern) => !Array.contains(left, pattern)),
        Array.map((pattern) => [pattern, []])
      )
    )
  const narrowed = yield* Effect.forEach(
    options.paths,
    (file) =>
      Effect.map(
        options.read(file),
        Option.map(({ text }) => {
          const left = leftIn(file, text)
          // The text is kept only for an engine to search.
          const search =
            engine !== undefined && Array.isReadonlyArrayNonEmpty(left)
              ? Option.some<PatternSearch>({ file, text, patterns: left })
              : Option.none()
          return { file, key: keyOf(text), left, search }
        })
      ),
    { concurrency: readsAtOnce }
  ).pipe(Effect.map(Array.getSomes))
  const screened = yield* Clock.currentTimeMillis
  const searches = Array.getSomes(Array.map(narrowed, ({ search }) => search))
  const found = engine === undefined || Array.isReadonlyArrayEmpty(searches) ? [] : yield* engine.find(searches)
  const done = yield* Clock.currentTimeMillis
  const pairs = Array.reduce(narrowed, 0, (sum, { file }) => sum + options.patternsOf(file).length)
  const left = Array.reduce(narrowed, 0, (sum, { left }) => sum + left.length)
  yield* Effect.logDebug(
    `Traits' patterns: ${left} of ${pairs} pairs of a file and a pattern hold the words the pattern needs, told in ${(screened - started) / 1000} s; the engine took ${(done - screened) / 1000} s for them.`
  )
  const byFile = new Map<string, { readonly key: string; readonly left: ReadonlyArray<TraitCodePattern> }>(
    Array.map(narrowed, ({ file, key, left }) => [file, { key, left }])
  )
  const searched = new Map<string, PatternMatches>(
    pipe(
      Array.getSomes(Array.map(narrowed, ({ search }) => search)),
      Array.zip(found),
      Array.map(([{ file }, matches]) => [file, matches])
    )
  )
  return Effect.fnUntraced(function* (file: string, text: string) {
    const known = byFile.get(file)
    const fresh = known !== undefined && known.key === keyOf(text)
    const left = fresh ? known.left : leftIn(file, text)
    const matches: ReadonlyArray<PatternMatches> = fresh
      ? Array.fromNullishOr(searched.get(file))
      : engine !== undefined && Array.isReadonlyArrayNonEmpty(left)
        ? yield* engine.find([{ file, text, patterns: left }])
        : []
    return new Map([...unsearched(file, left), ...Array.flatMap(matches, (found) => [...found])])
  })
})
