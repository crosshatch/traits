import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noAssertionlessTest } from "./no_assertionless_test.ts"

RuleTester.describe = describe
RuleTester.it = it

const filename = "/repo/test/example.test.ts"
const imports = 'import { assert, it } from "@effect/vitest"; import { Effect } from "effect";'
const error = (title: string) => ({ messageId: "noAssertions", data: { title } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-assertionless-test",
  noAssertionlessTest,
  {
    valid: [
      { code: `${imports} it("adds", () => { assert.strictEqual(add(1, 2), 3); });`, filename },
      {
        code: `${imports} it.effect("reads", () => Effect.gen(function* () { const value = yield* read; assert.isDefined(value); }));`,
        filename
      },
      { code: `${imports} const check = (value) => assert.ok(value); it("checks", () => { check(1); });`, filename },
      {
        code: `${imports} const expectRejected = Effect.fn(function* () { assert.fail("x"); }); it.effect("rejects", () => expectRejected());`,
        filename
      },
      {
        code: `${imports} const cases = Effect.gen(function* () { assert.ok(yield* read); }); it.effect("runs cases", () => cases);`,
        filename
      },
      { code: `${imports} it("does not throw on empty input", () => { parse(""); });`, filename },
      { code: `${imports} it.skip("later", () => {});`, filename },
      { code: `${imports} it("runs", () => {});`, filename: "/repo/src/helper.ts" }
    ],
    invalid: [
      { code: `${imports} it("adds", () => { add(1, 2); });`, filename, errors: [error("adds")] },
      {
        code: `${imports} it.effect("reads", () => Effect.gen(function* () { yield* read; }));`,
        filename,
        errors: [error("reads")]
      },
      { code: `${imports} it.live("waits", () => Effect.sleep("1 millis"));`, filename, errors: [error("waits")] }
    ]
  }
)
