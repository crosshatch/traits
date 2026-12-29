import { type Column, sql } from "drizzle-orm"

/** The value an upsert proposed for a column, for use in its conflict update. */
export const excluded = (column: Column) => sql`excluded.${sql.identifier(column.name)}`
