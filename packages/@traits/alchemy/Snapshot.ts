import { fileURLToPath } from "node:url"

import { ALCHEMY_DEFAULT_TABLE } from "@alchemy.run/sql/Migrations/AlchemyFormat"
import type { SqlMigrationSnapshot } from "@alchemy.run/sql/Migrations/Embedded"
import { readMigrationRecords } from "@alchemy.run/sql/Migrations/Records"
import { Effect } from "effect"

// Native Worker entrypoints use the same capture and activation engine as Cloudflare.SqlMigrations.
// Resolve relative to the resource so importing it from another stack cannot select that stack's SQL.
export const snapshot = readMigrationRecords(fileURLToPath(new URL("drizzle", import.meta.url))).pipe(
  Effect.map((records): SqlMigrationSnapshot => ({
    _tag: "Cloudflare.SqlMigrations",
    table: ALCHEMY_DEFAULT_TABLE,
    records
  }))
)
