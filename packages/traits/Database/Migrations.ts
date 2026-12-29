import * as Context from "effect/Context"
import * as S from "effect/Schema"

import migrations from "./migrations.json" with { type: "json" }

/** The statements that bring a database from one released schema to the next. */
export type Migration = typeof Migration.Type
export const Migration = S.Struct({ name: S.String, statements: S.Array(S.String) })

/** Every migration, oldest first. After changing the tables, run `pnpm exec drizzle-kit generate --name <name>` in packages/traits and then `pnpm tasks codegen`. Each has to change the schema, since the schema of a database tells which ones it has had. */
export class Migrations extends Context.Reference<ReadonlyArray<Migration>>("traits/Database/Migrations", {
  defaultValue: () => migrations
}) {}
