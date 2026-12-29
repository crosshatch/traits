import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noForbiddenTermInSymbolNames } from "./no_forbidden_term_in_symbol_names.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = { messageId: "forbiddenSymbolName" }

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-forbidden-term-in-symbol-names",
  noForbiddenTermInSymbolNames,
  {
    valid: [
      "declare const schema: ExternalSchema; const field = schema.shape.id;",
      "declare const outer: External; const value = outer.inner.shape;",
      "declare const schema: ExternalSchema; schema.shape.id.parse('x');",
      "const owner = { id: 1 }; const value = owner.id;"
    ],
    invalid: [
      { code: "const shape = 1;", errors: [error] },
      { code: "function shapeOf() {}", errors: [error] },
      { code: "type PayloadShape = { id: string };", errors: [error] },
      { code: "type Payload = { shape: string };", errors: [error] },
      {
        code: "declare const owner: External; const shape = 'field'; const value = owner[shape];",
        errors: 2
      }
    ]
  }
)
