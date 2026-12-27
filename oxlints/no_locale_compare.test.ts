import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noLocaleCompare } from "./no_locale_compare.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = (used: string) => ({ messageId: "locale", data: { used } })

tester.run("no-locale-compare", noLocaleCompare, {
  valid: [
    'import { Array, String } from "effect"; Array.sort(names, String.Order);',
    "const Intl = { Collator: class {} }; new Intl.Collator();"
  ],
  invalid: [
    { code: "names.sort((a, b) => a.localeCompare(b));", errors: [error("localeCompare")] },
    { code: "const collator = new Intl.Collator();", errors: [error("Intl.Collator")] }
  ]
})
