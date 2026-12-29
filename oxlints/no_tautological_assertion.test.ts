import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noTautologicalAssertion } from "./no_tautological_assertion.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { assert, expect } from "@effect/vitest";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-tautological-assertion",
  noTautologicalAssertion,
  {
    valid: [
      `${imports} assert.strictEqual(result, 2);`,
      `${imports} assert.strictEqual(3, items.length);`,
      `${imports} expect(add(1, 1)).toBe(2);`,
      `${imports} assert.deepStrictEqual(actual, expected);`,
      `${imports} assert.match(message, /missing/u);`,
      "other.strictEqual(1, 1);",
      `${imports} if (result === undefined) assert.fail("Expected a result");`
    ],
    invalid: [
      { code: `${imports} assert.isTrue(true);`, errors: [{ messageId: "constant" }] },
      { code: `${imports} expect(1 + 1).toBe(2);`, errors: [{ messageId: "constant" }] },
      { code: `${imports} expect(true).not.toBe(false);`, errors: [{ messageId: "constant" }] },
      {
        code: `${imports} assert.deepStrictEqual(report.files, report.files);`,
        errors: [{ messageId: "self", data: { subject: "report.files" } }]
      },
      { code: `${imports} expect(value).toEqual(value);`, errors: [{ messageId: "self", data: { subject: "value" } }] },
      { code: 'import { strict as check } from "node:assert"; check.ok(1);', errors: [{ messageId: "constant" }] }
    ]
  }
)
