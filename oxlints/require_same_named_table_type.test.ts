import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { requireSameNamedTableType } from "./require_same_named_table_type.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { sqliteTable, text } from "drizzle-orm/sqlite-core";'
const table = 'export const users = sqliteTable("users", { name: text() })'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "require-same-named-table-type",
  requireSameNamedTableType,
  {
    valid: [
      `${imports} export type users = typeof users; ${table}`,
      `${imports} const users = sqliteTable("users", { name: text() })`,
      `export const users = sqliteTable("users", {})`,
      `${imports} export type users = typeof users; ${table}; const read = (row: users["$inferSelect"]) => row.name`,
      `${imports} export type users = typeof users; ${table}; export type NewUser = Omit<users["$inferInsert"], "id">`,
      'import { pgTable as table } from "drizzle-orm/pg-core"; export type users = typeof users; export const users = table("users", {})'
    ],
    invalid: [
      { code: `${imports} ${table}`, errors: [{ messageId: "alias", data: { name: "users" } }] },
      {
        code: `${imports} export type users = typeof users; export const limit = 1; ${table}`,
        errors: [{ messageId: "alias", data: { name: "users" } }]
      },
      {
        code: `${imports} export type Users = typeof users; ${table}`,
        errors: [{ messageId: "alias", data: { name: "users" } }]
      },
      {
        code: `${imports} export type users = typeof users; ${table}; export type User = users["$inferSelect"]`,
        errors: [{ messageId: "model" }]
      },
      {
        code: `${imports} export type users = typeof users; ${table}; export type NewUser = typeof users.$inferInsert`,
        errors: [{ messageId: "model" }]
      },
      {
        code: `import type { InferSelectModel } from "drizzle-orm"; ${imports} export type users = typeof users; ${table}; export type User = InferSelectModel<typeof users>`,
        errors: [{ messageId: "model" }]
      }
    ]
  }
)
