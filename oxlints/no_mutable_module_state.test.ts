import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noMutableModuleState } from "./no_mutable_module_state.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = (name: string, functions: string) => ({ messageId: "mutableData", data: { name, functions } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-mutable-module-state",
  noMutableModuleState,
  {
    valid: [
      "const count = 0; export function read() { return count; }",
      "let mode = 'a'; if (process.env.B) mode = 'b'; export const read = () => mode;",
      "export function sum(xs) { let total = 0; for (const x of xs) total += x; return total; }",
      "const seen = new Set(); export function mark(id) { seen.add(id); }",
      "export const plugin = () => { let cached; return { get: () => (cached ??= load()) }; };"
    ],
    invalid: [
      {
        code: "let count = 0; export function bump() { count += 1; }",
        errors: [{ ...error("count", "1 function"), line: 1, column: 4, endLine: 1, endColumn: 9 }]
      },
      {
        code: "let cached; export const get = () => { cached ??= load(); return cached; }; export function reset() { cached = undefined; }",
        errors: [error("cached", "2 functions")]
      },
      {
        code: "var listeners = []; export function on(fn) { listeners = [...listeners, fn]; }",
        errors: [error("listeners", "1 function")]
      },
      { code: "let id = 0; export const next = () => id++;", errors: [error("id", "1 function")] },
      {
        code: "let a = 0, b = 0; export function swap() { [a, b] = [b, a]; }",
        errors: [error("a", "1 function"), error("b", "1 function")]
      }
    ]
  }
)
