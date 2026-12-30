import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"

import { GlobPatterns } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** Reads every trait file that applies. Reports those that do not parse, warns of disable patterns that cover no trait file, and names those whose preludes need an agent. */
export const traits = Effect.gen(function* () {
  const { disable } = yield* CurrentTraitsConfig
  const { enabled: traitFiles, disabled } = yield* Trait.partitioned
  const unmatched = Array.filter(disable, (pattern) => !Array.some(disabled, GlobPatterns.covering([pattern])))
  const read = yield* Effect.forEach(
    traitFiles,
    (file) =>
      Trait.read(file).pipe(
        Effect.result,
        Effect.map((result) => ({ file, result }))
      ),
    { concurrency: 16 }
  )
  const issues: Array<PreflightIssue> = []
  const preludes: Array<string> = []
  for (const { file, result } of read) {
    if (Result.isFailure(result)) {
      issues.push(PreflightIssue.cases.TraitInvalid.make({ cause: result.failure }))
    } else if (result.success.content.assertion !== undefined && result.success.content.prelude !== undefined) {
      preludes.push(file)
    }
  }
  return {
    issues,
    preludes,
    warnings: Array.isArrayNonEmpty(unmatched)
      ? [PreflightIssue.cases.DisableUnmatched.make({ patterns: unmatched })]
      : []
  }
}).pipe(Effect.withSpan("Preflight.traits"))
