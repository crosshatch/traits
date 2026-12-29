import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noPlaceholderImplementation } from "./no_placeholder_implementation.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { Effect } from "effect";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-placeholder-implementation",
  noPlaceholderImplementation,
  {
    valid: [
      "function add(a, b) { return a + b; }",
      "function noop() {}",
      "// The cache keeps the rest of the code fast.\nconst cache = new Map();",
      'function base() { throw new Error("Not implemented: subclasses must override this"); }',
      `${imports} const read = () => Effect.fail(new ReadError({ path }));`,
      { code: 'function f() { throw new Error("Not implemented"); }', filename: "/repo/test/fixture.test.ts" },
      "/** ... existing code */\nconst documented = 1;"
    ],
    invalid: [
      {
        code: "function load() {\n  const a = 1;\n  // ... rest of the code remains the same\n}",
        errors: [{ messageId: "elided", data: { comment: "... rest of the code remains the same" } }]
      },
      {
        code: "const items = [\n  first,\n  // other fields\n];",
        errors: [{ messageId: "elided", data: { comment: "other fields" } }]
      },
      {
        code: 'function save() { throw new Error("Not implemented"); }',
        errors: [{ messageId: "notImplemented", data: { name: "save", placeholder: 'Error("Not implemented")' } }]
      },
      {
        code: `${imports} const sync = () => Effect.die(new Error("not yet implemented"));`,
        errors: [
          { messageId: "notImplemented", data: { name: "sync", placeholder: 'Effect.die("not yet implemented")' } }
        ]
      },
      {
        code: "function validate(input) {\n  // TODO: validate input\n  return true;\n}",
        errors: [{ messageId: "stub", data: { name: "validate", comment: "TODO: validate input" } }]
      }
    ]
  }
)
