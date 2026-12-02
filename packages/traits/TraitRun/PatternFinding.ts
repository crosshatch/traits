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

/** Finds the patterns of a run in all of its files before any is checked, so the engine is given every file at once. A pattern is first ruled out, without the engine, in a file it cannot match: one in another language, or one that lacks a word the pattern needs. The engine is given only what is left. Gives what was found in a file for its text, which is found again, for that file alone, when the file has changed since. */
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
  /** What the patterns ruled out in a file match there, which is nothing, and what is left to look for in it, if anything. */
  const narrow = (file: string, text: string) => {
    const out = ruledOut(file, text)
    const own = options.patternsOf(file)
    const left = Array.filter(own, (pattern) => !out.has(pattern))
    const none = Array.filter(own, (pattern) => out.has(pattern))
    return {
      nothing: new Map(Array.map(none, (pattern) => [pattern, []])),
      search: Array.isReadonlyArrayNonEmpty(left)
        ? Option.some<PatternSearch>({ file, text, patterns: left })
        : Option.none()
    }
  }
  const narrowed = yield* Effect.forEach(
    options.paths,
    (file) =>
      Effect.map(
        options.read(file),
        Option.map(({ text }) => ({ file, key: keyOf(text), ...narrow(file, text) }))
      ),
    { concurrency: readsAtOnce }
  ).pipe(Effect.map(Array.getSomes))
  const searched = Array.filter(narrowed, ({ search }) => Option.isSome(search))
  const screened = yield* Clock.currentTimeMillis
  const searches = Array.getSomes(Array.map(searched, ({ search }) => search))
  const found = yield* engine.find(searches)
  const done = yield* Clock.currentTimeMillis
  const pairs = Array.reduce(narrowed, 0, (sum, { file }) => sum + options.patternsOf(file).length)
  const left = Array.reduce(searches, 0, (sum, { patterns }) => sum + patterns.length)
  yield* Effect.logDebug(
    `Traits' patterns: ${left} of ${pairs} pairs of a file and a pattern hold the words the pattern needs, told in ${(screened - started) / 1000} s; the engine took ${(done - screened) / 1000} s for them.`
  )
  const byFile = new Map<string, { readonly key: string; readonly matches: PatternMatches }>(
    Array.map(narrowed, ({ file, key, nothing }) => [file, { key, matches: nothing }])
  )
  Array.forEach(Array.zip(searched, found), ([{ file, key, nothing }, matches]) =>
    byFile.set(file, { key, matches: new Map([...nothing, ...matches]) })
  )
  return Effect.fnUntraced(function* (file: string, text: string) {
    const known = byFile.get(file)
    if (known !== undefined && known.key === keyOf(text)) {
      return known.matches
    }
    const { nothing, search } = narrow(file, text)
    const again: ReadonlyArray<PatternMatches> = Option.isSome(search) ? yield* engine.find([search.value]) : []
    return new Map([
      ...nothing,
      ...pipe(
        again,
        Array.flatMap((matches) => [...matches])
      )
    ])
  })
})
