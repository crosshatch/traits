import { integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"

import type { ModelProvider } from "../Provider/index.ts"

/** A model that something saved here came from. */
export type models = typeof models
export const models = sqliteTable(
  "models",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    provider: text().$type<ModelProvider>().notNull(),
    /** The provider's model ID. */
    model: text().notNull()
  },
  (table) => [unique().on(table.provider, table.model)]
)
