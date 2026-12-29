import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { pipeSchemaFieldModifiers } from "./pipe_schema_field_modifiers.ts"

RuleTester.describe = describe
RuleTester.it = it

const schema = 'import { Schema as S } from "effect"\n'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "pipe-schema-field-modifiers",
  pipeSchemaFieldModifiers,
  {
    valid: [
      `${schema}const Finding = S.Struct({ location: SourceLocation.pipe(S.optionalKey) })`,
      `${schema}const Finding = S.Struct({ location: SourceLocation.pipe(S.NullOr, S.optionalKey) })`,
      `${schema}const equals = S.toEquivalence(S.UndefinedOr(PositionRange))`,
      'import { Option } from "effect"\nconst flags = { verbose: Option.optional(flag) }',
      "const flags = { verbose: Flag.optional(flag) }"
    ],
    invalid: [
      {
        code: `${schema}const Finding = S.Struct({ location: S.optionalKey(SourceLocation) })`,
        errors: [{ messageId: "pipe", data: { modifier: "optionalKey" } }]
      },
      {
        code: `${schema}const Finding = S.Struct({ a: S.optional(A), b: S.NullOr(B), c: S.UndefinedOr(C) })`,
        errors: [
          { messageId: "pipe", data: { modifier: "optional" } },
          { messageId: "pipe", data: { modifier: "NullOr" } },
          { messageId: "pipe", data: { modifier: "UndefinedOr" } }
        ]
      }
    ]
  }
)
