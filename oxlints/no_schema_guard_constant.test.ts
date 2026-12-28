import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noSchemaGuardConstant } from "./no_schema_guard_constant.ts"

RuleTester.describe = describe
RuleTester.it = it

const schema = 'import { Schema as S } from "effect"\n'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-schema-guard-constant",
  noSchemaGuardConstant,
  {
    valid: [
      `${schema}export const toSegment = (value: unknown) => (S.is(Segment)(value) ? value : undefined)`,
      `${schema}export const check = (value: unknown) => {\n  const isSegment = S.is(Segment)\n  return isSegment(value)\n}`,
      `${schema}export const isSegment = (value: unknown) => S.is(Segment)(value) && value.size > 0`,
      "const isSegment = Other.is(Segment)"
    ],
    invalid: [
      { code: `${schema}const isSegment = S.is(Segment)`, errors: [{ messageId: "inline" }] },
      { code: `${schema}export const isSegment = S.is(Segment)`, errors: [{ messageId: "inline" }] },
      {
        code: 'import * as Schema from "effect/Schema"\nconst isSegment = Schema.is(Segment)',
        errors: [{ messageId: "inline" }]
      }
    ]
  }
)
