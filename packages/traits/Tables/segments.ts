import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core"

import { assessments } from "./assessments.ts"

/** The model's assessment of one segment of a file. The four position columns are null when it covers the whole file. */
export type segments = typeof segments
export const segments = sqliteTable(
  "segments",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    assessment: integer()
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    startLine: integer(),
    startColumn: integer(),
    endLine: integer(),
    endColumn: integer(),
    applicability: real().notNull(),
    /** Null exactly when applicability is zero. */
    adherence: real(),
    /** The agent's explanation for accepting this segment despite its score. */
    disputed: text()
  },
  (table) => [
    index("segments_by_location").on(
      table.assessment,
      table.startLine,
      table.startColumn,
      table.endLine,
      table.endColumn
    )
  ]
)
