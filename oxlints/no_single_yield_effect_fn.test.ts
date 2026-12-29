import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noSingleYieldEffectFn } from "./no_single_yield_effect_fn.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { Effect } from "effect";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-single-yield-effect-fn",
  noSingleYieldEffectFn,
  {
    valid: [
      `${imports} const load = Effect.fn("load")((id: string) => read(id))`,
      `${imports} const load = Effect.fn("load")(function* (id: string) { const row = yield* read(id); return row.name })`,
      `${imports} const load = Effect.fn("load")(function* (id: string) { yield* log(id); return yield* read(id) })`,
      `${imports} const load = Effect.fn("load")(function* (id: string) { yield* read(id) })`,
      `${imports} const load = Effect.fn("load")(function* (id: string) { return read(id) })`,
      `${imports} const load = Effect.fnUntraced(function* (id: string) { return (yield* read(id)).name })`,
      'const load = Effect.fn("load")(function* (id: string) { return yield* read(id) })'
    ],
    invalid: [
      {
        code: `${imports} const load = Effect.fn("load")(function* (id: string) { return yield* read(id) })`,
        errors: [{ messageId: "fn" }]
      },
      {
        code: `${imports} const load = Effect.fn(function* (id: string) { return yield* read(id).pipe(Effect.map(name)) })`,
        errors: [{ messageId: "fn" }]
      },
      {
        code: `${imports} const load = Effect.fn("load")(function* (id: string) { return yield* read(id) }, Effect.orDie)`,
        errors: [{ messageId: "fn" }]
      },
      {
        code: `${imports} const load = Effect.fnUntraced(function* (id: string) { return yield* read(id) })`,
        errors: [{ messageId: "fnUntraced" }]
      }
    ]
  }
)
