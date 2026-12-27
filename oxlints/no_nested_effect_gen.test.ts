import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noNestedEffectGen } from "./no_nested_effect_gen.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = { messageId: "nested" }

tester.run("no-nested-effect-gen", noNestedEffectGen, {
  valid: [
    'import { Effect } from "effect"; Effect.gen(function* () { const a = yield* one; return a; });',
    'import { Effect } from "effect"; Effect.gen(function* () { yield* Effect.gen(function* () {}).pipe(Effect.scoped); });',
    'import { Effect } from "effect"; Effect.gen(function* () { yield* Effect.forEach(xs, () => Effect.gen(function* () {})); });',
    'import { Effect } from "effect"; function* plain() { yield* Effect.gen(function* () {}); }'
  ],
  invalid: [
    {
      code: 'import { Effect } from "effect"; Effect.gen(function* () { yield* Effect.gen(function* () { yield* one; }); });',
      errors: [error]
    },
    {
      code: 'import { Effect } from "effect"; const f = Effect.fn("f")(function* () { return yield* Effect.gen(function* () { return 1; }); });',
      errors: [error]
    }
  ]
})
