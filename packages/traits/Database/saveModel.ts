import * as Effect from "effect/Effect"

import type { ModelReference } from "../Provider/index.ts"
import { T } from "../Tables/index.ts"
import { Database } from "./Database.ts"

/** The row of a model, added when it is not saved yet. */
export const saveModel = Effect.fnUntraced(function* (model: ModelReference) {
  const db = yield* Database
  const [row] = yield* db
    .insert(T.models)
    .values(model)
    .onConflictDoUpdate({ target: [T.models.provider, T.models.model], set: model })
    .returning({ id: T.models.id })
  if (row === undefined) {
    return yield* Effect.die("The model upsert returned no row")
  }
  return row
})
