import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noManagedRuntimeInEffect } from "./no_managed_runtime_in_effect.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = { messageId: "runtime" }

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-managed-runtime-in-effect",
  noManagedRuntimeInEffect,
  {
    valid: [
      'import { ManagedRuntime } from "effect"; export const runtime = ManagedRuntime.make(layer);',
      'import { ManagedRuntime } from "effect"; export const handler = async () => ManagedRuntime.make(layer);'
    ],
    invalid: [
      {
        code: 'import { Effect, ManagedRuntime } from "effect"; Effect.gen(function* () { const runtime = ManagedRuntime.make(layer); });',
        errors: [error]
      },
      {
        code: 'import { Effect, ManagedRuntime } from "effect"; Effect.fn("f")(function* () { yield* Effect.sync(() => ManagedRuntime.make(layer)); });',
        errors: [error]
      }
    ]
  }
)
