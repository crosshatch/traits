import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noTimeoutDieInTests } from "./no_timeout_die_in_tests.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (method: string) => ({ messageId: "die", data: { method } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-timeout-die-in-tests",
  noTimeoutDieInTests,
  {
    valid: [
      { code: 'import { Effect } from "effect"; Effect.dieMessage("timed out");', filename: "src/a.ts" },
      { code: 'import { Effect } from "effect"; Effect.die(new Error("unreachable"));', filename: "test/a.test.ts" },
      { code: 'import { Effect } from "effect"; wait.pipe(Effect.timeout("1 second"));', filename: "test/a.test.ts" }
    ],
    invalid: [
      {
        code: 'import { Effect } from "effect"; wait.pipe(Effect.timeoutOrElse({ duration: "1 second", orElse: () => Effect.dieMessage("Timed out waiting for ready") }));',
        filename: "test/a.test.ts",
        errors: [error("dieMessage")]
      },
      {
        code: 'import { Effect } from "effect"; Effect.die(new Error("gave up after " + n));',
        filename: "test/helpers/wait.ts",
        errors: [error("die")]
      }
    ]
  }
)
