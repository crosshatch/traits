import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferDurationConstructors } from "./prefer_duration_constructors.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (api: string, value: string) => ({ messageId: "number", data: { api, value } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-duration-constructors",
  preferDurationConstructors,
  {
    valid: [
      'import { Effect } from "effect"; Effect.sleep("10 millis");',
      'import { Duration, Effect } from "effect"; Effect.sleep(Duration.millis(10));',
      'import { Schedule } from "effect"; Schedule.spaced("1 second");',
      'import { Schedule } from "effect"; Schedule.recurs(3);',
      'import { Effect } from "effect"; Effect.timeout(delay);',
      "const Effect = { sleep: (n: number) => n }; Effect.sleep(10);"
    ],
    invalid: [
      { code: 'import { Effect } from "effect"; Effect.sleep(10);', errors: [error("Effect.sleep", "10")] },
      {
        code: 'import * as E from "effect/Effect"; program.pipe(E.timeout(5_000));',
        errors: [error("Effect.timeout", "5_000")]
      },
      { code: 'import { Schedule } from "effect"; Schedule.spaced(100);', errors: [error("Schedule.spaced", "100")] },
      {
        code: 'import { Effect } from "effect"; program.pipe(Effect.timeoutOrElse({ duration: 50, orElse }));',
        errors: [error("Effect.timeoutOrElse", "50")]
      }
    ]
  }
)
