import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferSchemaTaggedUnion } from "./prefer_schema_tagged_union.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-schema-tagged-union",
  preferSchemaTaggedUnion,
  {
    valid: [
      "type Shape = typeof Shape.Type;",
      'type One = { readonly _tag: "One"; readonly n: number } | undefined;',
      "type Kind = { readonly kind: 'a' } | { readonly kind: 'b' };"
    ],
    invalid: [
      {
        code: 'type Shape = { readonly _tag: "Circle"; readonly r: number } | { readonly _tag: "Square"; readonly side: number };',
        errors: [{ messageId: "taggedUnion" }]
      }
    ]
  }
)
