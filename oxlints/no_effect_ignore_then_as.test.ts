import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noEffectIgnoreThenAs } from "./no_effect_ignore_then_as.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = { messageId: "ignoreThenAs" }
const imports = 'import { Effect, pipe } from "effect";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-effect-ignore-then-as",
  noEffectIgnoreThenAs,
  {
    valid: [
      `${imports} program.pipe(Effect.as(1));`,
      `${imports} program.pipe(Effect.ignore);`,
      `${imports} program.pipe(Effect.as(1), Effect.ignore);`,
      `${imports} program.pipe(Effect.ignore, Effect.tap(log), Effect.as(1));`
    ],
    invalid: [
      { code: `${imports} program.pipe(Effect.ignore, Effect.as(1));`, errors: [error] },
      { code: `${imports} pipe(program, Effect.ignore, Effect.as(undefined));`, errors: [error] }
    ]
  }
)
