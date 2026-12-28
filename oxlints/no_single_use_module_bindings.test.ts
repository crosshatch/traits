import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noSingleUseModuleBindings } from "./no_single_use_module_bindings.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-single-use-module-bindings",
  noSingleUseModuleBindings,
  {
    valid: [
      "const parse = make(Schema)\nexport const a = () => parse(1)\nexport const b = () => parse(2)",
      "export const parse = make(Schema)\nexport const a = () => parse(1)",
      "const parse = make(Schema)\nexport { parse }",
      "const double = (value: number) => value * 2\nexport const a = double(1)",
      "const run = Effect.fn(function* () {})\nexport const a = run()",
      "const unused = make(Schema)",
      "const Shape = make(Schema)\nexport type Shape = typeof Shape",
      "const { parse } = make(Schema)\nexport const a = parse(1)",
      "let count = 0\nexport const a = () => count",
      "const limit = 5\nexport const a = (value: number) => value > limit",
      "const names = new Set([1, 2])\nexport const a = (value: number) => names.has(value)",
      'const labels = { a: 1 }\nexport const a = (key: "a") => labels[key]',
      "export const a = () => {\n  const parse = make(Schema)\n  return parse(1)\n}"
    ],
    invalid: [
      {
        code: "const parse = make(Schema)\n\nexport const a = (input: string) => parse(input)",
        output: null,
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: "const Parts = make(Schema)\n\nexport const Whole = Parts.pipe(join)",
        output: "\nexport const Whole = make(Schema).pipe(join)",
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: "const limit = 2 + 3\nexport const a = limit * 2",
        output: "export const a = (2 + 3) * 2",
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: 'const error = { messageId: "a" }\nexport const a = { error }',
        output: 'export const a = { error: { messageId: "a" } }',
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: "/** Parses. */\nconst parse = make(Schema)\nexport const a = parse(1)",
        output: null,
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: "const parse: Parser = make(Schema)\nexport const a = parse(1)",
        output: null,
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: "const a = one(), b = two()\nexport const c = a(b, b)",
        output: null,
        errors: [{ messageId: "singleUse" }]
      }
    ]
  }
)
