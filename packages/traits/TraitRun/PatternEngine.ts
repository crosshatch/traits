import { Array, Context, Effect } from "effect"

import type { InputRange } from "../Input/InputRange.ts"
import type { TraitCodePattern } from "../Trait/TraitPattern.ts"

/** Where each of the patterns matches in a file's text, as the ranges of the code it matches. A pattern that is missing could not be checked, such as one that does not compile, and a trait with it is asked about as if it had no pattern. */
export type PatternMatches = ReadonlyMap<TraitCodePattern, ReadonlyArray<InputRange>>

/** A file whose text the patterns are looked for in. */
export interface PatternSearch {
  /** The file's path, relative to the workspace root, which tells its language. */
  readonly file: string
  readonly text: string
  readonly patterns: ReadonlyArray<TraitCodePattern>
}

/** What finds the code that traits' GritQL patterns match. */
export interface PatternEngineService {
  /** Where each of its patterns matches in each of the files, in the order of the files, found for all of them at once. A pattern written for another language than a file's matches nothing in it. */
  readonly find: (searches: ReadonlyArray<PatternSearch>) => Effect.Effect<ReadonlyArray<PatternMatches>>
}

/** Finds the code that traits' patterns match. Hosts supply the engine; without one, no pattern is checked beyond the words it needs, so a trait is asked about a file that holds them as if it had no pattern. */
export const PatternEngine = Context.Reference<PatternEngineService>("traits/TraitRun/PatternEngine", {
  defaultValue: () => ({ find: (searches) => Effect.succeed(Array.map(searches, () => new Map())) })
})
