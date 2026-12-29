import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { requireTaggedEnumFactory } from "./require_tagged_enum_factory.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { Data } from "effect";'
const alias = "type Outcome = Data.TaggedEnum<{ Pass: {}; Fail: { reason: string } }>"
const factory = "const Outcome = Data.taggedEnum<Outcome>()"

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "require-tagged-enum-factory",
  requireTaggedEnumFactory,
  {
    valid: [
      `${imports} ${alias}; ${factory}`,
      `${imports} export ${alias}; export ${factory}`,
      `${imports} ${factory}; ${alias}`,
      `${imports} const Action = Data.taggedEnum<Prompt.ActionDefinition>()`,
      alias,
      `import * as D from "effect/Data"; type Outcome = D.TaggedEnum<{ Pass: {} }>; const Outcome = D.taggedEnum<Outcome>()`
    ],
    invalid: [
      { code: `${imports} ${alias}`, errors: [{ messageId: "factory", data: { name: "Outcome" } }] },
      {
        code: `${imports} ${alias}; const outcome = Data.taggedEnum<Outcome>()`,
        errors: [{ messageId: "factory", data: { name: "Outcome" } }]
      },
      {
        code: `${imports} ${alias}; const Outcome = { Pass: () => ({ _tag: "Pass" }) }`,
        errors: [{ messageId: "factory", data: { name: "Outcome" } }]
      },
      {
        code: `${imports} export ${alias}; ${factory}`,
        errors: [{ messageId: "exported", data: { name: "Outcome" } }]
      },
      {
        code: `${imports} ${alias}; export ${factory}`,
        errors: [{ messageId: "exported", data: { name: "Outcome" } }]
      }
    ]
  }
)
