import * as Array from "effect/Array"
import * as S from "effect/Schema"

/** A question cannot fit in a request beside the shared input, however the batch is split. */
export class BatchOversizedError extends S.TaggedError<BatchOversizedError, { readonly brand: unique symbol }>()(
  "BatchOversizedError",
  {
    questions: S.Array(S.String).annotateKey({
      description: "The questions that exceed the request limit on their own."
    })
  }
) {
  override get message() {
    return `These questions exceed the request limit on their own: ${Array.join(this.questions, ", ")}.`
  }
}
