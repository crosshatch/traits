import * as Cause from "effect/Cause"
import * as Predicate from "effect/Predicate"

/** The message of the failure at the bottom of a chain of causes, which is the one that says what went wrong. */
export const rootMessage = (cause: unknown): string => {
  const squashed = Cause.isCause(cause) ? Cause.squash(cause) : cause
  if (!Predicate.isError(squashed)) {
    return String(squashed)
  }
  return squashed.cause === undefined ? squashed.message : rootMessage(squashed.cause)
}
