import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferBetweenLength } from "./prefer_between_length.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-between-length",
  preferBetweenLength,
  {
    valid: [
      "const Items = S.Array(Item).check(S.isBetweenLength(1, 4))",
      "const Name = S.String.check(isNonBlank, S.isMaxLength(500))",
      "const Name = S.String.check(S.isMinLength(1))",
      "const Pair = S.Struct({ a: S.String.check(S.isMinLength(1)), b: S.String.check(S.isMaxLength(4)) })"
    ],
    invalid: [
      {
        code: "const Items = S.Array(Item).check(S.isMinLength(1), S.isMaxLength(4))",
        errors: [{ messageId: "between" }]
      },
      {
        code: "const Items = S.Array(Item).check(S.isMaxLength(4), isUnique, S.isMinLength(1))",
        errors: [{ messageId: "between" }]
      },
      {
        code: "const Items = S.Array(Item).check(S.isMinLength(1)).check(S.isMaxLength(4))",
        errors: [{ messageId: "between" }]
      }
    ]
  }
)
