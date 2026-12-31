import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import { GlobPatterns } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** Reads every trait file that applies. Reports those that do not parse, with the ones in the format of an earlier release as one issue, and warns of disable patterns that cover no trait file. */
export const traits = Effect.gen(function* () {
  const { disable } = yield* CurrentTraitsConfig
  const { enabled: traitFiles, disabled } = yield* Trait.partitioned
  const unmatched = Array.filter(disable, (pattern) => !Array.some(disabled, GlobPatterns.covering([pattern])))
  return yield* Effect.forEach(traitFiles, (file) => Trait.read(file).pipe(Effect.result), { concurrency: 16 }).pipe(
    Effect.map((read) => {
      const failures = Array.getFailures(read)
      const outdated = Array.map(
        Array.filter(failures, (failure) => failure.outdated),
        (failure) => failure.path
      )
      const invalid = Array.filter(failures, (failure) => !failure.outdated)
      return {
        issues: [
          ...(Array.isArrayNonEmpty(outdated) ? [PreflightIssue.cases.TraitsOutdated.make({ paths: outdated })] : []),
          ...Array.map(invalid, (cause) => PreflightIssue.cases.TraitInvalid.make({ cause }))
        ],
        warnings: Array.isArrayNonEmpty(unmatched)
          ? [PreflightIssue.cases.DisableUnmatched.make({ patterns: unmatched })]
          : []
      }
    })
  )
}).pipe(Effect.withSpan("Preflight.traits"))
