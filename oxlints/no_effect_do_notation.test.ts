import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noEffectDoNotation } from "./no_effect_do_notation.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (member: string) => ({ messageId: "doNotation", data: { member } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-effect-do-notation",
  noEffectDoNotation,
  {
    valid: [
      'import { Effect } from "effect"; Effect.gen(function* () { const a = yield* one; return a; });',
      "const Effect = { Do: 1 }; Effect.Do;"
    ],
    invalid: [
      {
        code: 'import { Effect } from "effect"; Effect.Do.pipe(Effect.bind("a", () => one));',
        errors: [error("Do"), error("bind")]
      },
      {
        code: 'import * as E from "effect/Effect"; one.pipe(E.bindTo("a"), E.let("b", ({ a }) => a));',
        errors: [error("bindTo"), error("let")]
      }
    ]
  }
)
