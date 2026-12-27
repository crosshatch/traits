import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noLengthComparison } from "./no_length_comparison.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = { messageId: "length" }

tester.run("no-length-comparison", noLengthComparison, {
  valid: [
    'import { Array } from "effect"; if (Array.isReadonlyArrayNonEmpty(items)) use(items);',
    'import { String } from "effect"; const blank = String.isEmpty(text);',
    "const last = items.length - 1;",
    "const many = items.length > 1;",
    "const zero = items[0] === 0;"
  ],
  invalid: [
    { code: "if (items.length === 0) return;", errors: [error] },
    { code: "const any = items.length > 0;", errors: [error] },
    { code: "const any = 0 !== text.length;", errors: [error] },
    { code: "const any = (items as string[]).length != 0;", errors: [error] }
  ]
})
