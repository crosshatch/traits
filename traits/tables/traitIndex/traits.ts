import { sqliteTable, text } from "drizzle-orm/sqlite-core"

export type traits = typeof traits
export const traits = sqliteTable("traits", {
  name: text().primaryKey(),
  subject: text(),
  assertion: text().notNull(),
  purpose: text().notNull(),
  body: text(),
  // Content hash of the Markdown file the row was indexed from.
  version: text().notNull()
})
