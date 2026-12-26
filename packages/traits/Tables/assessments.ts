import { integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"

import { models } from "./models.ts"

/** What one model has assessed of one version of a trait's criteria against one version of a file. */
export type assessments = typeof assessments
export const assessments = sqliteTable(
  "assessments",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    path: text().notNull(),
    traitPath: text().notNull(),
    model: integer()
      .notNull()
      .references(() => models.id, { onDelete: "cascade" }),
    fileDigest: text().notNull(),
    /** Identifies the trait's subject, assertion, purpose and optional body. */
    criteriaDigest: text().notNull(),
    /** Whether every segment of the file has been saved. */
    complete: integer({ mode: "boolean" }).notNull(),
    /** Whether the user passed this file for this trait without assessing it. */
    baselined: integer({ mode: "boolean" }).notNull().default(false)
  },
  (table) => [unique().on(table.path, table.traitPath, table.model, table.fileDigest, table.criteriaDigest)]
)
