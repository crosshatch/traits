import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noReturnTypeOfFunction } from "./no_return_type_of_function.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-return-type-of-function",
  noReturnTypeOfFunction,
  {
    valid: [
      "interface Options { readonly split: Splitter }",
      "type Result<F extends (...args: never) => unknown> = ReturnType<F>",
      "const match = Match.withReturnType<string>()"
    ],
    invalid: [
      {
        code: "interface Options { readonly split: ReturnType<typeof Splitter.make> }",
        errors: [{ messageId: "named" }]
      },
      { code: "type Handle = ReturnType<typeof setTimeout>", errors: [{ messageId: "named" }] }
    ]
  }
)
