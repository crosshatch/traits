import { Effect, Result } from "effect"

import * as Trait from "../Trait/index.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** Reads every trait file. Reports those that do not parse, and names those whose preludes need an agent. */
export const traits = Effect.gen(function* () {
  const { traitFiles } = yield* WorkspaceFiles.list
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
  return { issues, preludes }
}).pipe(Effect.withSpan("Preflight.traits"))
