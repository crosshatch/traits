import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noChainedTypeAssertions } from "./no_chained_type_assertions.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-chained-type-assertions",
  noChainedTypeAssertions,
  {
    valid: [
      "const value = input as User",
      "const value = (input as User)",
      "const value = ({ id: 1 } as const) as const",
      "const value = f(input as User) as Result"
    ],
    invalid: [
      { code: "const value = input as unknown as User", errors: [{ messageId: "chained" }] },
      { code: "const value = (input as unknown) as User", errors: [{ messageId: "chained" }] },
      { code: "const value = <User>(<unknown>input)", errors: [{ messageId: "chained" }] },
      { code: "const value = ({ id: 1 } as const) as User", errors: [{ messageId: "chained" }] },
      { code: "const value = input as unknown as Middle as User", errors: [{ messageId: "chained" }] }
    ]
  }
)
