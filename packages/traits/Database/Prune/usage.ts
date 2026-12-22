import { lte } from "drizzle-orm"
import { Clock, Effect } from "effect"

import { AllowanceWindow } from "../../Allowance/AllowanceWindow.ts"
import { T } from "../../Tables/index.ts"
import { Database } from "../Database.ts"

/** Deletes usage that has left the allowance window. */
export const usage = Effect.gen(function* () {
  const db = yield* Database
  const now = yield* Clock.currentTimeMillis
  yield* db.delete(T.usage).where(lte(T.usage.created, now - AllowanceWindow))
}).pipe(Effect.withSpan("Database.Prune.usage"))
