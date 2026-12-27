import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noEagerAcquire } from "./no_eager_acquire.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = { messageId: "eager" }

tester.run("no-eager-acquire", noEagerAcquire, {
  valid: [
    'import { Effect } from "effect"; Effect.acquireRelease(Effect.sync(() => new Socket()), (s) => Effect.sync(() => s.close()));',
    'import { Effect } from "effect"; Effect.acquireRelease(Effect.sync(() => { const s = new Socket(); return s; }), close);',
    'import { Effect } from "effect"; Effect.acquireRelease(Effect.tryPromise(() => open()), close);'
  ],
  invalid: [
    {
      code: 'import { Effect } from "effect"; const s = new Socket(); Effect.acquireRelease(Effect.succeed(s), close);',
      errors: [error]
    },
    {
      code: 'import { Effect } from "effect"; const s = new Socket(); Effect.acquireRelease(Effect.sync(() => s), close);',
      errors: [error]
    },
    { code: 'import * as E from "effect/Effect"; E.acquireRelease(E.succeed(new Socket()), close);', errors: [error] }
  ]
})
