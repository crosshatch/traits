import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noThrowStatement } from "./no_throw_statement.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = { messageId: "throwStatement" }

tester.run("no-throw-statement", noThrowStatement, {
  valid: [
    'import { Effect } from "effect"; const f = Effect.fail(new NotFound());',
    'import { Result } from "effect"; const split = (n: number) => (n < 0 ? Result.fail(n) : Result.succeed(n));'
  ],
  invalid: [
    { code: 'function f() { throw new RangeError("too small"); }', errors: [error] },
    { code: "if (!ready) throw cause;", errors: [error] }
  ]
})
