import { index, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"

import { models } from "../../../Tables/models.ts"
import { vector } from "./vector.ts"

/** What one embedding model made of one text. Nothing here says what the text was or what it belonged to. */
export type embeddings = typeof embeddings
export const embeddings = sqliteTable(
  "embeddings",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    model: integer()
      .notNull()
      .references(() => models.id, { onDelete: "cascade" }),
    /** The SHA-256 digest of the exact text the model was given. */
    digest: text().notNull(),
    vector: vector().notNull(),
    /** When the embedding was last read, to within a day. Embeddings unread for long enough are deleted. */
    used: integer().notNull()
  },
  (table) => [unique().on(table.model, table.digest), index("embeddings_used").on(table.used)]
)
