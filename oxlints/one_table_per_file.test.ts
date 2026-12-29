import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { oneTablePerFile } from "./one_table_per_file.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { sqliteTable, text } from "drizzle-orm/sqlite-core";'
const users = 'export const users = sqliteTable("users", { name: text() })'
const posts = 'export const posts = sqliteTable("posts", { title: text() })'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run("one-table-per-file", oneTablePerFile, {
  valid: [
    `${imports} ${users}`,
    `${imports} ${users}; export const limit = 1`,
    `${users}; ${posts}`,
    `${imports} const build = () => [sqliteTable("a", {}), sqliteTable("b", {})]`
  ],
  invalid: [
    {
      code: `${imports} ${users}; ${posts}`,
      errors: [{ messageId: "second", data: { first: "users", name: "posts" } }]
    },
    {
      code: `${imports} ${users}; const drafts = sqliteTable("drafts", {}); ${posts}`,
      errors: [
        { messageId: "second", data: { first: "users", name: "drafts" } },
        { messageId: "second", data: { first: "users", name: "posts" } }
      ]
    }
  ]
})
