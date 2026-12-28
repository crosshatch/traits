import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { requireSchemaTypeDocs } from "./require_schema_type_docs.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "require-schema-type-docs",
  requireSchemaTypeDocs,
  {
    valid: [
      "/** A whole number of tokens. */\nexport type TokenCount = typeof TokenCount.Type\nexport const TokenCount = S.Natural",
      "/**\n * A whole number of tokens.\n */\nexport type TokenCount = typeof TokenCount.Type",
      "type TokenCount = typeof TokenCount.Type",
      "export type Name = string",
      "export type Options = typeof defaults",
      "export type Encoded = typeof TokenCount.Encoded",
      "export type Count = S.Schema.Type<typeof TokenCount>",
      "export const TokenCount = S.Natural"
    ],
    invalid: [
      {
        code: "export type TokenCount = typeof TokenCount.Type\nexport const TokenCount = S.Natural",
        errors: [{ messageId: "document" }]
      },
      {
        code: "// A whole number of tokens.\nexport type TokenCount = typeof TokenCount.Type",
        errors: [{ messageId: "document" }]
      },
      {
        code: "/* A whole number of tokens. */\nexport type TokenCount = typeof TokenCount.Type",
        errors: [{ messageId: "document" }]
      },
      {
        code: "/** The limit. */\nexport const limit = 4\nexport type Usd = typeof Money.Usd.Type",
        errors: [{ messageId: "document" }]
      }
    ]
  }
)
