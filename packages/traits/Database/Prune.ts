import { lte } from "drizzle-orm"
import { Clock, Effect } from "effect"

import { AllowanceWindow } from "../Allowance/AllowanceWindow.ts"
import { T } from "../Tables/index.ts"
import type { Database } from "./Database.ts"

export const run = Effect.fn("Database.Prune.run")(function* (db: typeof Database.Service) {
  const now = yield* Clock.currentTimeMillis
  yield* db.delete(T.usage).where(lte(T.usage.created, now - AllowanceWindow))
})
