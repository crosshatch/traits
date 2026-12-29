import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noPromiseChainsInTests } from "./no_promise_chains_in_tests.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (method: string) => ({ messageId: "chain", data: { method } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-promise-chains-in-tests",
  noPromiseChainsInTests,
  {
    valid: [
      { code: "fetch(url).then((response) => response.json());", filename: "src/client.ts" },
      {
        code: 'import { Effect } from "effect"; program.pipe(Effect.catch(() => fallback));',
        filename: "test/a.test.ts"
      },
      { code: 'import { Effect } from "effect"; Effect.catch(program, () => fallback);', filename: "test/a.test.ts" }
    ],
    invalid: [
      { code: "fetch(url).then((response) => response.json());", filename: "test/a.test.ts", errors: [error("then")] },
      {
        code: "run().catch(() => {}).finally(done);",
        filename: "src/a.test.ts",
        errors: [error("finally"), error("catch")]
      }
    ]
  }
)
