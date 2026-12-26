import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noRuntimeTypeof } from "./no_runtime_typeof.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = { messageId: "runtimeTypeof" }

tester.run("no-runtime-typeof", noRuntimeTypeof, {
  valid: [
    'const isServer = typeof document === "undefined"',
    'const missing = "undefined" !== typeof process',
    "type Encoding = typeof encoding",
    "const ok = Predicate.isString(input)"
  ],
  invalid: [
    { code: 'if (typeof input === "string") use(input)', errors: [error] },
    { code: "if (typeof input === undefined) use(input)", errors: [error] },
    { code: "const kind = typeof input", errors: [error] },
    {
      code: 'const isString = (value: unknown): value is string => typeof value === "string"',
      errors: [error]
    }
  ]
})
