import { integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"

import type { DecisionModelProvider } from "../TraitsConfig/ModelConfig.ts"

/** A decision model that has assessed something. */
export type models = typeof models
export const models = sqliteTable(
  "models",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    provider: text().$type<DecisionModelProvider>().notNull(),
    /** The provider's model ID. */
    model: text().notNull()
  },
  (table) => [unique().on(table.provider, table.model)]
)
