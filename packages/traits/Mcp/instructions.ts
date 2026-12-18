import { Array, Effect, Option, String } from "effect"

import * as Preflight from "../Preflight/index.ts"
import * as TraitsVersion from "../TraitsVersion.ts"

const usage = String.stripMargin(`
| Traits are the project's durable conventions, each with an assertion that files are checked against. Call evaluate every time a file or directory in the project changes, whether you changed it yourself or ran a command that may have, and before you report the work as done. Fix confirmed violations with minimal behavior-preserving edits, following the guidance returned for the violated trait, then call evaluate again until none remain. Before making edits, call dispute once for all verified false positives, giving each latest finding ID and its concrete evidence. Do not weaken a trait to silence a finding.
`)

export const instructions = Effect.gen(function* () {
  const [problem, update] = yield* Effect.all(
    [
      Preflight.run.pipe(
        Effect.as(Option.none<string>()),
        Effect.catch(({ message }) =>
          Effect.succeedSome(
            `Traits cannot run until its setup is fixed. Tell the user now, before any other work, and fix what you can. evaluate checks the setup again on every call.\n\n${message}`
          )
        )
      ),
      TraitsVersion.updateNotice.pipe(Effect.map(Option.map((notice) => `Warning: ${notice}`)))
    ],
    { concurrency: "unbounded" }
  )
  return Array.join([...Array.getSomes([problem, update]), usage], "\n\n")
}).pipe(Effect.withSpan("Mcp.instructions"))
