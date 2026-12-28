import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noTestLifecycleHooks } from "./no_test_lifecycle_hooks.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (hook: string) => ({ messageId: "hook", data: { hook } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-test-lifecycle-hooks",
  noTestLifecycleHooks,
  {
    valid: [
      { code: "beforeEach(reset);", filename: "src/a.ts" },
      { code: 'import { it } from "@effect/vitest"; it.effect("works", () => program);', filename: "test/a.test.ts" }
    ],
    invalid: [
      {
        code: 'import { beforeEach } from "vitest"; beforeEach(reset);',
        filename: "test/a.test.ts",
        errors: [error("beforeEach")]
      },
      { code: "test.afterAll(close);", filename: "src/a.test.ts", errors: [error("afterAll")] }
    ]
  }
)
