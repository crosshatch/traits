import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noMutableServiceState } from "./no_mutable_service_state.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (name: string) => ({ messageId: "mutableState", data: { name } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-mutable-service-state",
  noMutableServiceState,
  {
    valid: [
      'import { Effect, Layer, MutableRef } from "effect"; export const layer = Layer.effect(Tag, Effect.gen(function* () { const count = MutableRef.make(0); return { bump: () => MutableRef.increment(count) }; }));',
      'import { Effect, Layer } from "effect"; export const layer = Effect.gen(function* () { let root = yield* start; while (yield* more(root)) root = next(root); return { root }; }).pipe(Layer.effect(Tag));',
      'import { Layer } from "effect"; export const layer = Layer.sync(Tag, () => ({ sum: (xs) => { let total = 0; for (const x of xs) total += x; return total; } }));',
      "export const make = () => { let count = 0; return () => count++; };"
    ],
    invalid: [
      {
        code: 'import { Effect, Layer } from "effect"; export const layer = Layer.effect(Tag, Effect.gen(function* () { let current = new Map(); return { reset: () => { current = new Map(); } }; }));',
        errors: [error("current")]
      },
      {
        code: 'import { Layer } from "effect"; export const layer = Layer.sync(Tag, () => { let next = 1; return () => next++; });',
        errors: [error("next")]
      },
      {
        code: 'import * as L from "effect/Layer"; import { Effect } from "effect"; export const layer = Effect.gen(function* () { let hits = 0; return { read: () => hits }; }).pipe(L.effect(Tag));',
        errors: [error("hits")]
      },
      {
        code: 'import { Context, Effect } from "effect"; class Counter extends Context.Service<Counter>()("Counter", { make: Effect.gen(function* () { let n = 0; return { inc: () => ++n }; }) }) {}',
        errors: [error("n")]
      }
    ]
  }
)
