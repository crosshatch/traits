import { Array, Effect, String } from "effect"

import { lineageLasts } from "./lineageLasts.ts"
import * as LocalTraitSet from "./LocalTraitSet.ts"
import { reservedNames } from "./reservedNames.ts"
import { revisionsExplained } from "./revisionsExplained.ts"
import * as TraitHistory from "./TraitHistory.ts"
import { TraitIntegrityError } from "./TraitIntegrityError.ts"
import { TraitSet } from "./TraitSet.ts"

/**
 * Checks the traits kept in a directory of the repository, and the retired ones kept in its
 * retired directory: each file parses and is named for its trait, no name is
 * both in force and retired, each trait descends only from traits that will
 * exist once it merges, and each revision since the base says why.
 */
export const ensureTraitIntegrity = Effect.fnUntraced(function* (options: {
  /** The directory the traits are kept in, relative to the repository root. */
  readonly directory: string
  /**
   * The commit the traits will be merged into. A trait can descend only from
   * traits that exist now or that existed in this commit's history, since
   * traits added and removed again on the way to it are lost once it merges,
   * as by a squash; and a trait that differs from this commit's must
   * say why. HEAD when omitted.
   */
  readonly base?: string | undefined
}) {
  const base = options.base ?? "HEAD"
  const directory = String.replace(options.directory, /\/+$/u, "")
  return yield* Effect.gen(function* () {
    const set = yield* TraitSet
    const problems = [
      ...set.problems,
      ...(yield* reservedNames),
      ...(yield* lineageLasts),
      ...(yield* revisionsExplained)
    ]
    if (Array.isReadonlyArrayNonEmpty(problems)) {
      return yield* TraitIntegrityError.make({ problems })
    }
    return { active: set.active.length, retired: set.retired.length }
  }).pipe(Effect.provide([LocalTraitSet.layer(directory), TraitHistory.layer({ directory, base })]))
})
