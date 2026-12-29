import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noUnionOfPickedCases } from "./no_union_of_picked_cases.ts"

RuleTester.describe = describe
RuleTester.it = it

const schema = 'import { Schema as S } from "effect"\n'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-union-of-picked-cases",
  noUnionOfPickedCases,
  {
    valid: [
      `${schema}const Choice = S.TaggedUnion({ Fund: { value }, Decline: {} })`,
      `${schema}const Value = S.Union([S.String, S.Number])`,
      `${schema}const reason = Reason.cases.Query.make({ cause })`,
      "const Choice = Other.Union([Outer.cases.A, Outer.cases.B])"
    ],
    invalid: [
      {
        code: `${schema}const Choice = S.Union([Outer.cases.A, Outer.cases.B])`,
        errors: [{ messageId: "nest" }]
      },
      {
        code: `${schema}const Choice = S.Union([Outer.cases.A, Other])`,
        errors: [{ messageId: "nest" }]
      }
    ]
  }
)
