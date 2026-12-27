import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noInvisibleUnicode } from "./no_invisible_unicode.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })

tester.run("no-invisible-unicode", noInvisibleUnicode, {
  valid: [
    'const greeting = "hello";',
    'const escaped = "\\u200B";',
    'const family = "\u{1F468}\u200D\u{1F469}";',
    '\uFEFFconst bom = "leading byte order mark";'
  ],
  invalid: [
    { code: 'const name = "ad\u200Bmin";', errors: [{ messageId: "invisible", data: { character: "U+200B" } }] },
    {
      code: 'const access = "user"; // \u202E } \u2066if (isAdmin)\u2069 \u2066 begin admins only',
      errors: [
        { messageId: "bidi", data: { character: "U+202E" } },
        { messageId: "bidi", data: { character: "U+2066" } },
        { messageId: "bidi", data: { character: "U+2069" } },
        { messageId: "bidi", data: { character: "U+2066" } }
      ]
    },
    { code: 'const hidden = "x\u{E0041}";', errors: [{ messageId: "tag", data: { character: "U+E0041" } }] }
  ]
})
