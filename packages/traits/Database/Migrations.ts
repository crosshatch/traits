import * as Context from "effect/Context"

import type { Migration } from "./Migration.ts"
import migrations from "./migrations.json" with { type: "json" }

/** SQLite user_version counts applied migrations. Append only, including for data-only changes.
 * Run `pnpm exec drizzle-kit generate --name <name>` in packages/traits and then `pnpm tasks codegen`. */
export class Migrations extends Context.Reference<ReadonlyArray<Migration>>("traits/Database/Migrations", {
  defaultValue: () => migrations
}) {}
