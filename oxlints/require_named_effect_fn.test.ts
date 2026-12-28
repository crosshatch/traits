import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { requireNamedEffectFn } from "./require_named_effect_fn.ts"

RuleTester.describe = describe
RuleTester.it = it

const unnamed = { messageId: "unnamed" }

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "require-named-effect-fn",
  requireNamedEffectFn,
  {
    valid: [
      'import { Effect } from "effect"; const f = Effect.fn("Module.f")(function* (n: number) { return n });',
      'import { Effect } from "effect"; const f = Effect.fnUntraced(function* (n: number) { return n });',
      'import { Effect } from "effect"; const name = "Module.f"; const f = Effect.fn(name)(function* () {});',
      "const Effect = { fn: (f: unknown) => f }; Effect.fn(function* () {});"
    ],
    invalid: [
      {
        code: 'import { Effect } from "effect"; const f = Effect.fn(function* (n: number) { return n });',
        errors: [unnamed]
      },
      {
        code: 'import * as E from "effect/Effect"; const f = E.fn(function* () {}, E.orDie);',
        errors: [unnamed]
      },
      {
        code: 'import { Effect } from "effect"; hook("before", Effect.fn((event: unknown) => Effect.succeed(event)));',
        errors: [unnamed]
      }
    ]
  }
)
