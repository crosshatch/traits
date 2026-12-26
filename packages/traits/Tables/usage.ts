import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

export type usage = typeof usage
export const usage = sqliteTable(
  "usage",
  {
    id: integer().primaryKey(),
    /** The run that made the request. An agent's MCP server inherits the session of the run that started the agent. */
    session: text().notNull(),
    input: integer().notNull(),
    output: integer().notNull(),
    /** Nanodollars, counting only what the provider reported. */
    cost: integer().notNull(),
    unpriced: integer().notNull(),
    /** Acknowledging a missing price leaves the original usage and cost intact. */
    acknowledged: integer({ mode: "boolean" }).notNull().default(false),
    created: integer().notNull()
  },
  (table) => [index("usage_created").on(table.created)]
)
