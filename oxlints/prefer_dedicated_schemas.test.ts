import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferDedicatedSchemas } from "./prefer_dedicated_schemas.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-dedicated-schemas",
  preferDedicatedSchemas,
  {
    valid: [
      "const Count = S.Natural",
      "const Line = S.Int.check(S.isGreaterThan(0))",
      "const Floor = S.Int.check(S.isGreaterThanOrEqualTo(1))",
      "const Usd = S.Finite.check(S.isGreaterThanOrEqualTo(0))",
      "const Count = S.Int.check(S.isGreaterThanOrEqualTo(0, { message: 'negative' }))",
      "const Name = S.String.check(S.isMinLength(2))",
      "const Name = S.String.check(S.isNonEmpty({ message: 'empty' }))",
      "const Name = S.String.check(S.isMaxLength(4), S.isNonEmpty())",
      "const Names = S.Array(S.String).check(S.isMaxLength(4))",
      "const Names = S.NonEmptyArray(S.String)",
      "const Count = S.NumberFromString.check(S.isInt())",
      "const Count = Int.check(S.isGreaterThanOrEqualTo(0))",
      "const names = items.check(isNonEmpty())"
    ],
    invalid: [
      {
        code: "const Count = S.Int.check(S.isGreaterThanOrEqualTo(0))",
        output: "const Count = S.Natural",
        errors: [{ messageId: "dedicated" }]
      },
      {
        code: "const Offset = S.Int.check(S.isGreaterThanOrEqualTo(0)).pipe(S.brand('Offset'))",
        output: "const Offset = S.Natural.pipe(S.brand('Offset'))",
        errors: [{ messageId: "dedicated" }]
      },
      {
        code: "const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThan(10))",
        output: "const Count = Schema.Natural.check(Schema.isLessThan(10))",
        errors: [{ messageId: "dedicated" }]
      },
      {
        code: "const Count = S.Number.check(S.isInt())",
        output: "const Count = S.Int",
        errors: [{ messageId: "dedicated" }]
      },
      {
        code: "const Name = S.String.check(S.isNonEmpty())",
        output: "const Name = S.NonEmptyString",
        errors: [{ messageId: "dedicated" }]
      },
      {
        code: "const Name = S.String.check(S.isMinLength(1), isTrimmed)",
        output: "const Name = S.NonEmptyString.check(isTrimmed)",
        errors: [{ messageId: "dedicated" }]
      },
      {
        code: "const Names = S.Array(S.String).check(S.isMinLength(1))",
        output: "const Names = S.NonEmptyArray(S.String)",
        errors: [{ messageId: "dedicated" }]
      },
      {
        code: "const Names = S.Array(S.Struct({ name: S.String })).check(S.isNonEmpty(), isUnique)",
        output: "const Names = S.NonEmptyArray(S.Struct({ name: S.String })).check(isUnique)",
        errors: [{ messageId: "dedicated" }]
      }
    ]
  }
)
