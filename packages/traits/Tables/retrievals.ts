import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

/** Append-only assessment history. Source excerpts and retrieved evidence are never stored. */
export const retrievals = sqliteTable(
  "retrievals",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    binding: text().notNull(),
    selector: text().notNull(),
    assessmentKey: text().notNull(),
    plan: text().notNull(),
    answer: text().notNull(),
    dismissed: text()
  },
  (table) => [
    index("retrievals_by_selector").on(table.selector, table.id),
    index("retrievals_by_key").on(table.assessmentKey)
  ]
)
