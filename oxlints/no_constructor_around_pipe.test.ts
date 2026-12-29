import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noConstructorAroundPipe } from "./no_constructor_around_pipe.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-constructor-around-pipe",
  noConstructorAroundPipe,
  {
    valid: [
      "const names = pipe(items, Array.map(name), (values) => new Set(values))",
      "const names = new Set(Array.map(items, name))",
      "const names = new Set(items)",
      "const pairs = new Map(entries, pipe(items, Array.map(name)))",
      "const names = new Set(pipeline(items))",
      "const names = new Set()"
    ],
    invalid: [
      {
        code: "const names = new Set(pipe(items, Array.map(name)))",
        output: "const names = pipe(items, Array.map(name), (value) => new Set(value))",
        errors: [{ messageId: "wrapped" }]
      },
      {
        code: "const names = new Set<string>(items.pipe(Array.map(name)))",
        output: "const names = items.pipe(Array.map(name), (value) => new Set<string>(value))",
        errors: [{ messageId: "wrapped" }]
      },
      {
        code: "const names = new Set(\n  pipe(\n    items,\n    Array.map(name)\n  )\n)",
        output: "const names = pipe(\n    items,\n    Array.map(name), (value) => new Set(value)\n  )",
        errors: [{ messageId: "wrapped" }]
      },
      {
        code: "const error = new value.Failure(pipe(items, Array.map(name)))",
        output: null,
        errors: [{ messageId: "wrapped" }]
      },
      {
        code: "const names = new Set(items.pipe())",
        output: null,
        errors: [{ messageId: "wrapped" }]
      }
    ]
  }
)
