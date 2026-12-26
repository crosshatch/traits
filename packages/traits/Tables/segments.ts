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
    conformingProbability: real().notNull(),
    deviationProbability: real().notNull(),
    notApplicableProbability: real().notNull(),
    /** The agent's reason for dismissal. */
    dismissed: text()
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
