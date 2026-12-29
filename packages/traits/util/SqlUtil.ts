import { type Column, sql, type SQLWrapper } from "drizzle-orm"

/** The sum of a column, or 0 when no rows match. */
export const sumOrZero = (column: SQLWrapper) => sql<number>`coalesce(sum(${column}), 0)`

/** The value an upsert proposed for a column, for use in its conflict update. */
export const excluded = (column: Column) => sql`excluded.${sql.identifier(column.name)}`
