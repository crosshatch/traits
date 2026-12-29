import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noTypeofMemberIndex } from "./no_typeof_member_index.ts"

RuleTester.describe = describe
RuleTester.it = it

const provider = 'import * as ProviderClient from "./ProviderClient.ts"\n'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-typeof-member-index",
  noTypeofMemberIndex,
  {
    valid: [
      `${provider}type Client = ProviderClient.CompatibleClient`,
      "type Item = ReadonlyArray<string>[number]",
      'const local = { a: 1 }\ntype A = (typeof local)["a"]'
    ],
    invalid: [
      {
        code: "const group = [1, 2]\ntype Item = (typeof group)[number]",
        errors: [{ messageId: "element", data: { name: "group" } }]
      },
      {
        code: 'import { values } from "./values.ts"\ntype Item = (typeof values)[number]',
        errors: [{ messageId: "element", data: { name: "values" } }]
      },
      {
        code: `${provider}type Client = (typeof ProviderClient)[ProviderClient.CompatibleClientName]`,
        errors: [{ messageId: "named", data: { name: "ProviderClient" } }]
      },
      {
        code: `${provider}type Client = (typeof ProviderClient)["openrouter" | "cloudflare"]`,
        errors: [{ messageId: "named", data: { name: "ProviderClient" } }]
      },
      {
        code: 'import { clients } from "./clients.ts"\ntype Client = (typeof clients)["openrouter"]',
        errors: [{ messageId: "named", data: { name: "clients" } }]
      }
    ]
  }
)
