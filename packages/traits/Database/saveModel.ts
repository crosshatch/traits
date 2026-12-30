import * as Effect from "effect/Effect"

import type { ModelReference } from "../Provider/index.ts"
import { T } from "../Tables/index.ts"
import { Database } from "./Database.ts"
import { DatabaseError, DatabaseErrorReason } from "./DatabaseError.ts"

/** The row of a model, added when it is not saved yet. */
export const saveModel = Effect.fnUntraced(function* (model: ModelReference) {
  const db = yield* Database
  return yield* db
    .insert(T.models)
    .values(model)
    .onConflictDoUpdate({ target: [T.models.provider, T.models.model], set: model })
    .returning({ id: T.models.id })
    .pipe(
      Effect.map(([row]) => row),
      Effect.flatMap(Effect.fromNullishOr),
      Effect.catchTags({
        NoSuchElementError: (cause) =>
          DatabaseError.make({ reason: DatabaseErrorReason.cases.MissingModelRow.make({ cause }) })
      })
    )
})
