import { Array, Effect, Option, String } from "effect"

import * as Preflight from "../Preflight/index.ts"
import * as UpdateNotice from "../UpdateNotice.ts"

const usage = String.stripMargin(`
| Traits are the project's durable conventions, each with an assertion that files are checked against. Call evaluate every time a file or directory in the project changes, whether you changed it yourself or ran a command that may have, and before you report the work as done. Fix confirmed violations with minimal behavior-preserving edits, following the guidance returned for the violated trait, then call evaluate again until none remain. Before making edits, call dismiss once for all verified false positives where dismissible is true, giving each latest finding ID and its concrete evidence. Use inspect to read the latest assessment scores, verdicts and filter exclusions without running another evaluation. Do not weaken a trait to silence a finding.
|
| When user feedback or a review comment expresses a reusable project convention, check existing traits for overlap. Propose a new trait or a refinement with a concrete example and any important exceptions. Keep one-off fixes local. Once the user authorizes the change, use evolve to record it and explain the reason, then call evaluate.
`)

export const instructions = Effect.gen(function* () {
  const notice = yield* UpdateNotice.UpdateNotice
  const update = Option.map(notice, (message) => `Warning: ${message}`)
  const problem = yield* Preflight.run.pipe(
    Effect.as(Option.none<string>()),
    Effect.catch(({ message }) =>
      Effect.succeedSome(
        `Traits cannot run until its setup is fixed. Tell the user now, before any other work, and fix what you can. evaluate checks the setup again on every call.\n\n${message}`
      )
    )
  )
  return Array.join([...Array.getSomes([update, problem]), usage], "\n\n")
}).pipe(Effect.withSpan("Mcp.instructions"))
