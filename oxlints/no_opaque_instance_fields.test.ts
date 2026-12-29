import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noOpaqueInstanceFields } from "./no_opaque_instance_fields.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { Schema as S } from "effect";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-opaque-instance-fields",
  noOpaqueInstanceFields,
  {
    valid: [
      `${imports} class Id extends S.Opaque<Id>()(S.String) {}`,
      `${imports} class Id extends S.Opaque<Id>()(S.String) { static make(value: string) { return value; } }`,
      `${imports} class User extends S.Class<User>("User")({ name: S.String }) { get label() { return this.name; } }`
    ],
    invalid: [
      {
        code: `${imports} class Id extends S.Opaque<Id>()(S.String) { get short() { return 1; } }`,
        errors: [{ messageId: "instanceMember", data: { name: "short" } }]
      },
      {
        code: `import * as Schema from "effect/Schema"; class Id extends Schema.Opaque<Id>()(Schema.String) { cached = 1; }`,
        errors: [{ messageId: "instanceMember", data: { name: "cached" } }]
      }
    ]
  }
)
