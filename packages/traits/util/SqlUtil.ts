import { sql, type SQLWrapper } from "drizzle-orm"

/** The sum of a column, or 0 when no rows match. */
export const sumOrZero = (column: SQLWrapper) => sql<number>`coalesce(sum(${column}), 0)`
