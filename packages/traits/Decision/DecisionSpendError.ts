import { Schema as S } from "effect"

/** A request was answered, but what its provider reported it consumed cannot be counted against the allowance. */
export class DecisionSpendError extends S.TaggedError<DecisionSpendError, { readonly brand: unique symbol }>()(
  "DecisionSpendError",
  {
    description: S.String.annotateKey({ description: "Why the reported usage or cost was rejected." })
  }
) {
  override get message() {
    return `The decision model's provider reported usage or cost that cannot be recorded: ${this.description}`
  }
}
