import { and, eq } from "drizzle-orm"
import * as Effect from "effect/Effect"

import type { ModelReference } from "../Provider/index.ts"
import { T } from "../Tables/index.ts"
import { Database } from "./Database.ts"

/** The row of a model something was saved from, if any was. Nothing is written. */
export const findModel = Effect.fnUntraced(function* (model: ModelReference) {
  const db = yield* Database
  return yield* db
    .select({ id: T.models.id })
    .from(T.models)
    .where(and(eq(T.models.provider, model.provider), eq(T.models.model, model.model)))
    .pipe(Effect.map(([saved]) => saved))
})
