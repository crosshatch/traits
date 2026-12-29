import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noPerCallCacheConstruction } from "./no_per_call_cache_construction.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = { messageId: "perCall" }

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-per-call-cache-construction",
  noPerCallCacheConstruction,
  {
    valid: [
      'import { Cache, Effect, Layer } from "effect"; Layer.effect(Tag, Effect.gen(function* () { const cache = yield* Cache.make({ capacity: 10, lookup }); return { get: cache.get }; }));',
      'import { Effect } from "effect"; const load = Effect.gen(function* () { return yield* Effect.cached(fetchConfig); });'
    ],
    invalid: [
      {
        code: 'import { Cache, Effect } from "effect"; const get = Effect.fn("get")(function* (key: string) { const cache = yield* Cache.make({ capacity: 10, lookup }); return yield* cache.get(key); });',
        errors: [error]
      },
      {
        code: 'import { Effect } from "effect"; const read = Effect.fnUntraced(function* () { const once = yield* Effect.cached(load); return yield* once; });',
        errors: [error]
      }
    ]
  }
)
