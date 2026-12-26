import { Cause, Predicate } from "effect"

/** The message of the failure at the bottom of a chain of causes, which is the one that says what went wrong. */
export const rootMessage = (error: unknown): string => {
  const cause = Cause.isCause(error) ? Cause.squash(error) : error
  if (!Predicate.isError(cause)) return String(cause)
  return cause.cause === undefined ? cause.message : rootMessage(cause.cause)
}
