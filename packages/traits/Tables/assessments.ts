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
    /** Identifies the trait's subject, assertion and purpose, which are all the model judges by. */
    criteriaDigest: text().notNull(),
    /** Whether every segment of the file has been saved. */
    complete: integer({ mode: "boolean" }).notNull()
  },
  (table) => [unique().on(table.path, table.traitPath, table.model, table.fileDigest, table.criteriaDigest)]
)
