import { integer, sqliteTable } from "drizzle-orm/sqlite-core"

/** The one row holds the allowance of this checkout. */
export type allowances = typeof allowances
export const allowances = sqliteTable("allowances", {
  id: integer().primaryKey(),
  /** Null means unset. Zero blocks spending and -1 removes the limit. */
  nanodollars: integer(),
  paused: integer({ mode: "boolean" }).notNull().default(false),
  updated: integer().notNull()
})
