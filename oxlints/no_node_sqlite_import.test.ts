import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noNodeSqliteImport } from "./no_node_sqlite_import.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-node-sqlite-import",
  noNodeSqliteImport,
  {
    valid: [
      'import { SqliteClient } from "@effect/sql-sqlite-node"',
      'import { SqlClient } from "effect/unstable/sql"',
      'import { open } from "./sqlite.ts"'
    ],
    invalid: [
      {
        code: 'import { DatabaseSync } from "node:sqlite"',
        errors: [{ messageId: "sqlClient", data: { source: "node:sqlite" } }]
      },
      {
        code: 'import { DatabaseSync } from "sqlite"',
        errors: [{ messageId: "sqlClient", data: { source: "sqlite" } }]
      }
    ]
  }
)
