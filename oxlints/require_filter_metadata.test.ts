import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { requireFilterMetadata } from "./require_filter_metadata.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { Schema as S } from "effect";'
const complete = '{ identifier: "Positive", title: "Positive", description: "A positive number." }'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "require-filter-metadata",
  requireFilterMetadata,
  {
    valid: [
      `${imports} S.makeFilter((n: number) => n > 0, ${complete});`,
      `${imports} S.makeFilterGroup([a, b], ${complete});`,
      `${imports} S.makeFilter((n: number) => n > 0, annotations);`,
      "Schema.makeFilter((n) => n > 0);"
    ],
    invalid: [
      {
        code: `${imports} S.makeFilter((n: number) => n > 0);`,
        errors: [
          { messageId: "missing", data: { constructor: "makeFilter", keys: "`identifier`, `title`, `description`" } }
        ]
      },
      {
        code: `${imports} S.makeFilter((n: number) => n > 0, { message: "Expected a positive number." });`,
        errors: [
          { messageId: "missing", data: { constructor: "makeFilter", keys: "`identifier`, `title`, `description`" } }
        ]
      },
      {
        code: `import * as Schema from "effect/Schema"; Schema.makeFilterGroup([a], { identifier: "Range", title: "Range" });`,
        errors: [{ messageId: "missing", data: { constructor: "makeFilterGroup", keys: "`description`" } }]
      }
    ]
  }
)
