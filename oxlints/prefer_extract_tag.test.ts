import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferExtractTag } from "./prefer_extract_tag.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })

tester.run("prefer-extract-tag", preferExtractTag, {
  valid: [
    'type Request = Types.ExtractTag<AllowanceOutcome, "InputRequired">',
    'type Completed = Extract<Call, { readonly status: "completed" }>',
    'type Narrow = Extract<Outcome, { readonly _tag: "A"; readonly kind: "x" }>',
    "type Text = Extract<Value, string>"
  ],
  invalid: [
    {
      code: 'type Request = Extract<AllowanceOutcome, { readonly _tag: "InputRequired" }>',
      errors: [{ messageId: "extractTag" }]
    },
    { code: 'type Either = Extract<Outcome, { _tag: "A" | "B" }>', errors: [{ messageId: "extractTag" }] }
  ]
})
