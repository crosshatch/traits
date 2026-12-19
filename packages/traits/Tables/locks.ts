import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

export type locks = typeof locks
export const locks = sqliteTable("locks", {
  key: text().primaryKey(),
  holder: text().notNull(),
  /** The process holding the lock. A waiter takes the lock once this process has died. */
  pid: integer().notNull()
})
