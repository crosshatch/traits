import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferEffectMatch } from "./prefer_effect_match.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester().run("prefer-effect-match", preferEffectMatch, {
  valid: [
    'kind === "a" ? first : fallback;',
    'kind === "a" ? first : other === "b" ? second : fallback;',
    "condition ? first : otherCondition ? second : fallback;"
  ],
  invalid: [
    {
      code: 'kind === "a" ? first : kind === "b" ? second : fallback;',
      errors: [{ messageId: "preferMatch" }]
    },
    {
      code: "`a` !== kind ? first : `b` === kind ? second : fallback;",
      errors: [{ messageId: "preferMatch" }]
    }
  ]
})
