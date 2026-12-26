import { integer, real, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"

import type { Relation } from "../Comparison/Relation.ts"
import { models } from "./models.ts"

/** How one decision model related one version of a trait's claim to one version of another's. */
export type comparisons = typeof comparisons
export const comparisons = sqliteTable(
  "comparisons",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    model: integer()
      .notNull()
      .references(() => models.id, { onDelete: "cascade" }),
    /** The lesser of the two claims' digests. */
    first: text().notNull(),
    /** The greater of the two claims' digests. */
    second: text().notNull(),
    relation: text().$type<Relation>().notNull(),
    /** The model's probability for the relation. */
    probability: real().notNull(),
    /** Evidence that the two claims can coexist, recorded separately from the model answer. */
    dismissed: text()
  },
  (table) => [unique().on(table.model, table.first, table.second)]
)
