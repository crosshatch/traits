import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noEffectRun } from "./no_effect_run.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = (runner: string) => ({ messageId: "run", data: { runner } })

tester.run("no-effect-run", noEffectRun, {
  valid: [
    'import { Effect } from "effect"; export const program = Effect.succeed(1);',
    'import { NodeRuntime } from "@effect/platform-node"; NodeRuntime.runMain(program);',
    "const Effect = { runSync: () => 1 }; Effect.runSync();"
  ],
  invalid: [
    { code: 'import { Effect } from "effect"; Effect.runSync(program);', errors: [error("runSync")] },
    { code: 'import * as E from "effect/Effect"; await E.runPromise(program);', errors: [error("runPromise")] },
    { code: 'import { Effect } from "effect"; Effect.runFork(program);', errors: [error("runFork")] },
    {
      code: 'import { Effect } from "effect"; const run = Effect.runPromiseWith(services);',
      errors: [error("runPromiseWith")]
    }
  ]
})
