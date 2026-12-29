import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferProvideLayerArray } from "./prefer_provide_layer_array.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (module: string, merge: string) => ({ messageId: "array", data: { module, merge } })
const imports = 'import { Effect, Layer } from "effect";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-provide-layer-array",
  preferProvideLayerArray,
  {
    valid: [
      `${imports} program.pipe(Effect.provide([a, b]))`,
      `${imports} Effect.provide(program, [a, b])`,
      `${imports} layer.pipe(Layer.provide([a, b]))`,
      `${imports} const merged = Layer.mergeAll(a, b); program.pipe(Effect.provide(merged))`,
      `${imports} program.pipe(Effect.provide(Layer.mergeAll(a, b).pipe(Layer.provideMerge(c))))`,
      `${imports} program.pipe(Effect.provide(a.pipe(Layer.merge(b))))`,
      `${imports} layer.pipe(Layer.provideMerge(Layer.mergeAll(a, b)))`,
      "program.pipe(Effect.provide(Layer.mergeAll(a, b)))"
    ],
    invalid: [
      { code: `${imports} program.pipe(Effect.provide(Layer.mergeAll(a, b)))`, errors: [error("Effect", "mergeAll")] },
      { code: `${imports} Effect.provide(program, Layer.mergeAll(a, b))`, errors: [error("Effect", "mergeAll")] },
      { code: `${imports} program.pipe(Effect.provide(Layer.merge(a, b)))`, errors: [error("Effect", "merge")] },
      { code: `${imports} layer.pipe(Layer.provide(Layer.mergeAll(a, b)))`, errors: [error("Layer", "mergeAll")] },
      { code: `${imports} Layer.provide(layer, Layer.merge(a, b))`, errors: [error("Layer", "merge")] }
    ]
  }
)
