import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noInlineSchemaType } from "./no_inline_schema_type.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-inline-schema-type",
  noInlineSchemaType,
  {
    valid: [
      "export type AllowanceAnswer = typeof AllowanceAnswer.Type",
      "const submit = (answer: AllowanceAnswer) => answer",
      "const decode = <A extends S.Top>(schema: A): typeof schema.Type => value",
      "type Encoded = typeof AllowanceAnswer.Encoded",
      "type Rows = typeof T.segments.$inferSelect"
    ],
    invalid: [
      {
        code: "const submit = (answer: typeof AllowanceAnswer.Type) => answer",
        errors: [{ messageId: "alias", data: { name: "AllowanceAnswer" } }]
      },
      {
        code: "type Answer = typeof AllowanceAnswer.Type",
        errors: [{ messageId: "alias", data: { name: "AllowanceAnswer" } }]
      },
      {
        code: "type Items = ReadonlyArray<typeof Allowance.AllowanceAnswer.Type>",
        errors: [{ messageId: "alias", data: { name: "AllowanceAnswer" } }]
      },
      {
        code: "type AllowanceAnswer = typeof Allowance.AllowanceAnswer.Type",
        errors: [{ messageId: "alias", data: { name: "AllowanceAnswer" } }]
      }
    ]
  }
)
