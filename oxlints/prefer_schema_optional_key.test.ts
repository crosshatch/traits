import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferSchemaOptionalKey } from "./prefer_schema_optional_key.ts"

RuleTester.describe = describe
RuleTester.it = it

const schema = 'import { Schema as S } from "effect"\n'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-schema-optional-key",
  preferSchemaOptionalKey,
  {
    valid: [
      `${schema}const A = S.Struct({ body: S.String.pipe(S.optionalKey) })`,
      `${schema}const A = S.Struct({ body: S.optionalKey(S.String) })`,
      'import { Option as S } from "effect"\nconst a = S.optional',
      "const a = S.optional"
    ],
    invalid: [
      {
        code: `${schema}const A = S.Struct({ cause: S.Defect().pipe(S.optional) })`,
        errors: [{ messageId: "optionalKey" }]
      },
      {
        code: `${schema}const A = S.Struct({ body: S.optional(S.String) })`,
        errors: [{ messageId: "optionalKey" }]
      },
      {
        code: 'import { Schema } from "effect"\nconst A = Schema.Struct({ body: Schema.String.pipe(Schema.optional) })',
        errors: [{ messageId: "optionalKey" }]
      }
    ]
  }
)
