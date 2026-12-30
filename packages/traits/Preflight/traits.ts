import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import { GlobPatterns } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** Reads every trait file that applies. Reports those that do not parse and warns of disable patterns that cover no trait file. */
export const traits = Effect.gen(function* () {
  const { disable } = yield* CurrentTraitsConfig
  const { enabled: traitFiles, disabled } = yield* Trait.partitioned
  const unmatched = Array.filter(disable, (pattern) => !Array.some(disabled, GlobPatterns.covering([pattern])))
  return yield* Effect.forEach(traitFiles, (file) => Trait.read(file).pipe(Effect.result), { concurrency: 16 }).pipe(
    Effect.map((read) => ({
      issues: Array.map(Array.getFailures(read), (cause) => PreflightIssue.cases.TraitInvalid.make({ cause })),
      warnings: Array.isArrayNonEmpty(unmatched)
        ? [PreflightIssue.cases.DisableUnmatched.make({ patterns: unmatched })]
        : []
    }))
  )
}).pipe(Effect.withSpan("Preflight.traits"))
