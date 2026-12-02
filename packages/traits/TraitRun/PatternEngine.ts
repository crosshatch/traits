import { Context, Effect } from "effect"

import type { InputRange } from "../Input/InputRange.ts"
import type { TraitCodePattern } from "../Trait/TraitPattern.ts"

/** Where each of the patterns matches in a file's text, as the ranges of the code it matches. A pattern that is missing could not be checked, such as one that does not compile, and a trait with it is asked about as if it had no pattern. */
export type PatternMatches = ReadonlyMap<TraitCodePattern, ReadonlyArray<InputRange>>

/** What finds the code that traits' GritQL patterns match. */
export interface PatternEngineService {
  /** Where each of the patterns matches in the text of a file, found for all of them at once. A pattern written for another language than the file's matches nothing in it. */
  readonly find: (options: {
    /** The file's path, relative to the workspace root, which tells its language. */
    readonly file: string
    readonly text: string
    readonly patterns: ReadonlyArray<TraitCodePattern>
  }) => Effect.Effect<PatternMatches>
}

/** Finds the code that traits' patterns match. Hosts supply the engine; without one, no pattern can be checked, so every trait is asked about as if it had none. */
export const PatternEngine = Context.Reference<PatternEngineService>("traits/TraitRun/PatternEngine", {
  defaultValue: () => ({ find: () => Effect.succeed(new Map()) })
})
