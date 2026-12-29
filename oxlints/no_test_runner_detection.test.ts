import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noTestRunnerDetection } from "./no_test_runner_detection.ts"

RuleTester.describe = describe
RuleTester.it = it

const filename = "/repo/packages/app/src/run.ts"
const error = (variable: string) => ({ messageId: "detection", data: { variable } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-test-runner-detection",
  noTestRunnerDetection,
  {
    valid: [
      { code: 'if (process.env.NODE_ENV === "production") enableCache();', filename },
      { code: 'import { Config } from "effect"; Config.String("PATH");', filename },
      { code: "if (process.env.VITEST) useFakes();", filename: "/repo/packages/app/test/setup.ts" },
      { code: "if (process.env.VITEST) useFakes();", filename: "/repo/packages/app/src/run.test.ts" }
    ],
    invalid: [
      { code: "if (process.env.VITEST) return { ok: true };", filename, errors: [error("VITEST")] },
      {
        code: 'const fake = process.env["JEST_WORKER_ID"] !== undefined;',
        filename,
        errors: [error("JEST_WORKER_ID")]
      },
      { code: 'if (process.env.NODE_ENV === "test") return [];', filename, errors: [error("NODE_ENV")] },
      { code: 'import { Config } from "effect"; Config.String("VITEST");', filename, errors: [error("VITEST")] }
    ]
  }
)
