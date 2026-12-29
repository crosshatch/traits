import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noSequentialEffectAll } from "./no_sequential_effect_all.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = { messageId: "sequential" }

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-sequential-effect-all",
  noSequentialEffectAll,
  {
    valid: [
      'import { Effect } from "effect"; Effect.all([a, b], { concurrency: 1 });',
      'import { Effect } from "effect"; Effect.all([a, b], { concurrency: "unbounded", discard: true });',
      'import { Effect } from "effect"; Effect.all(effects, { concurrency: 1, discard: true });'
    ],
    invalid: [
      {
        code: 'import { Effect } from "effect"; Effect.all([a, b], { concurrency: 1, discard: true });',
        errors: [error]
      },
      { code: 'import * as E from "effect/Effect"; E.all([a, b], { concurrency: 1 }).pipe(E.asVoid);', errors: [error] }
    ]
  }
)
