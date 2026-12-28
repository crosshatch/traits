import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noSingleUseLocalBindings } from "./no_single_use_local_bindings.ts"

RuleTester.describe = describe
RuleTester.it = it

const body = (text: string) => `export const run = function* (input: Input) {\n${text}\n}`

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-single-use-local-bindings",
  noSingleUseLocalBindings,
  {
    valid: [
      body("const batch = make(input)\nassertFits(batch)\nreturn stream(batch)"),
      body("const spend = yield* fromResponse(input)\nreturn record(spend)"),
      body("const total = (yield* count(input)) + 1\nreturn record(total)"),
      "export const run = async (input: Input) => {\n  const value = await load(input)\n  return parse(value)\n}",
      body("const { name } = input\nreturn greet(name)"),
      body("const double = (value: number) => value * 2\nreturn map(input, double)"),
      body("const parse = make(Schema)\nreturn parse(input)"),
      body("const limit: number = input.limit\nreturn take(limit)"),
      body("let count = size(input)\nreturn take(count)"),
      body("const first = one(input)\nlog(input)\nreturn take(first)"),
      body("const first = one(input)\nreturn take(two(input), first)"),
      body("const first = one(input)\nreturn expect(input).toBe(first)"),
      body("const first = one(input)\nreturn map(input, (item) => item + first)"),
      body("const first = one(input)\nif (input.ready) {\n  take(first)\n}"),
      body("const first = one(input)\nreturn input.ready ? take(first) : none"),
      body("const first = one(input)\nreturn input.ready && take(first)"),
      body("const first = one(input)\nfor (const item of input.items) {\n  take(item, first)\n}"),
      body("const Shape = make(input)\ntype Shape = typeof Shape"),
      "const first = one()\nexport const second = take(first)",
      body("// The first one.\nconst first = one(input)\nreturn take(first)"),
      body("const first = one(input)\n// Takes it.\nreturn take(first)"),
      body("const text = stripMargin(`\n  |a\n  |b\n`)\nreturn take(text)"),
      body("const ready = check(input)\nif (ready) {\n  start()\n}"),
      body("const items = list(input)\nreturn items.length"),
      body("const first = one(input)\nreturn first ?? input"),
      body("const first = one(input)\nreturn take(first, input)"),
      body("const label = pick(input)\nreturn label + 1")
    ],
    invalid: [
      {
        code: body("const decisions = fromIterable(input)\nreturn yield* decide({ input, decisions })"),
        output: body("return yield* decide({ input, decisions: fromIterable(input) })"),
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: body("const total = input.count + 1\nreturn total"),
        output: body("return (input.count + 1)"),
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: body("const first = one(input)\nconst second = [first]\nlog(second)\nreturn second"),
        output: body("const second = [one(input)]\nlog(second)\nreturn second"),
        errors: [{ messageId: "singleUse" }]
      },
      {
        code: body("const options = {\n  a: 1\n}\nreturn take(options)"),
        output: body("return take({\n  a: 1\n})"),
        errors: [{ messageId: "singleUse" }]
      }
    ]
  }
)
