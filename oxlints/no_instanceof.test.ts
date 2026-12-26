import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noInstanceof } from "./no_instanceof.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })

tester.run("no-instanceof", noInstanceof, {
  valid: ["const ok = Predicate.isError(value)", "const ok = S.is(User)(value)", "const schema = S.instanceOf(URL)"],
  invalid: [
    {
      code: "const ok = value instanceof Error",
      errors: [{ messageId: "builtin", data: { name: "Error", check: "`Predicate.isError(value)`" } }]
    },
    { code: "const ok = value instanceof Yaml.YAMLParseError", errors: [{ messageId: "instanceof" }] },
    { code: "class Error {}\nconst ok = value instanceof Error", errors: [{ messageId: "instanceof" }] },
    { code: "const ok = value instanceof Request", errors: [{ messageId: "instanceof" }] }
  ]
})
