import { Cause, Effect, Option, pipe, Schema as S } from "effect"

import { TraitParseError } from "./TraitStore.ts"

export class ToolExecutionError extends S.TaggedError<ToolExecutionError>()("ToolExecutionError", {
  details: S.String
}) {
  override get message() {
    return "Tool execution failed. Report the diagnostics to the user; do not treat this as a successful operation. Inspect stored traits before retrying a failed mutation."
  }
}

// Parse errors carry complete recovery instructions; a stack trace would only bury them.
const details = (cause: Cause.Cause<unknown>) =>
  pipe(
    Cause.findErrorOption(cause),
    Option.filter(S.is(TraitParseError)),
    Option.match({
      onNone: () => Cause.pretty(cause),
      onSome: (error) => `${error._tag}: ${error.message}`
    })
  )

export const fromCause = (cause: Cause.Cause<unknown>) =>
  Cause.hasInterruptsOnly(cause) ? Effect.interrupt : ToolExecutionError.make({ details: details(cause) })
