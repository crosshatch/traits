import { integer, sqliteTable } from "drizzle-orm/sqlite-core"

/** The one row holds the settings of the repository, kept in the main checkout and shared by its worktrees. */
export type settings = typeof settings
export const settings = sqliteTable("settings", {
  id: integer().primaryKey(),
  /** Whether evolutions are recorded in traits.journal. */
  journal: integer({ mode: "boolean" }).notNull().default(false),
  /** Whether the MCP server hides every tool but the one that turns Traits back on. */
  disabled: integer({ mode: "boolean" }).notNull().default(false)
})
