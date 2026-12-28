import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noBlanketCatchDefault } from "./no_blanket_catch_default.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (operator: string) => ({ messageId: "blanketDefault", data: { operator } })
const imports = 'import { Effect } from "effect";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-blanket-catch-default",
  noBlanketCatchDefault,
  {
    valid: [
      `${imports} program.pipe(Effect.catchTags({ NotFound: () => Effect.succeed([]) }));`,
      `${imports} program.pipe(Effect.catch((error) => Effect.fail(new Wrapped({ cause: error }))));`,
      `${imports} program.pipe(Effect.catch((error) => Effect.logError(error).pipe(Effect.as(0))));`,
      "program.pipe(Effect.catch(() => Effect.succeed(0)));"
    ],
    invalid: [
      { code: `${imports} program.pipe(Effect.catch(() => Effect.succeed([])));`, errors: [error("catch")] },
      {
        code: `${imports} program.pipe(Effect.catchCause(() => { return Effect.sync(() => 0); }));`,
        errors: [error("catchCause")]
      },
      {
        code: `import * as E from "effect/Effect"; E.catch(program, () => E.succeed(undefined));`,
        errors: [error("catch")]
      }
    ]
  }
)
