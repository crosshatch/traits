import { Effect, Schema as S } from "effect"

export class VectorStoreError extends S.TaggedError<VectorStoreError>()("VectorStoreError", {
  operation: S.String,
  table: S.optionalKey(S.String),
  cause: S.Defect()
}) {
  override get message() {
    return this.table === undefined
      ? `The vector store failed to ${this.operation}.`
      : `The vector store failed to ${this.operation} in table ${this.table}.`
  }
}

/** Runs a LanceDB call, failing with a `VectorStoreError` for the operation (and table) given when it rejects. */
export const tryVectorStore = <A>(operation: string, run: () => Promise<A>, table?: string) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => VectorStoreError.make({ operation, cause, ...(table === undefined ? {} : { table }) })
  })
