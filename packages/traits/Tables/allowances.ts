import { integer, sqliteTable } from "drizzle-orm/sqlite-core"

import type { AllowanceLimit } from "../Allowance/index.ts"

/** The one row holds the allowance of this checkout. */
export type allowances = typeof allowances
export const allowances = sqliteTable("allowances", {
  id: integer().primaryKey(),
  /** The tokens the decision model may consume in any seven days. */
  tokens: integer().$type<AllowanceLimit>().notNull(),
  updated: integer().notNull()
})
