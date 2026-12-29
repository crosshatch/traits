import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noLooseSatisfiesRecord } from "./no_loose_satisfies_record.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-loose-satisfies-record",
  noLooseSatisfiesRecord,
  {
    valid: [
      "const labels = { a: 'A' } satisfies Record<Key, string>",
      "const layers = { a: make } satisfies Record<Provider, (model: string) => Layer>",
      "const labels = { a: 'A' } as const satisfies Readonly<Record<Key, string>>",
      "const value = input satisfies unknown",
      "const table: Record<Key, unknown> = {}"
    ],
    invalid: [
      {
        code: "const layers = { a: make } satisfies Record<Provider, unknown>",
        errors: [{ messageId: "precise", data: { value: "unknown" } }]
      },
      {
        code: "const layers = { a: make } satisfies Record<Provider, any>",
        errors: [{ messageId: "precise", data: { value: "any" } }]
      },
      {
        code: "const layers = { a: make } satisfies Readonly<Record<Provider, Function>>",
        errors: [{ messageId: "precise", data: { value: "Function" } }]
      },
      {
        code: "const layers = { a: make } satisfies Record<Provider, {}>",
        errors: [{ messageId: "precise", data: { value: "{}" } }]
      }
    ]
  }
)
