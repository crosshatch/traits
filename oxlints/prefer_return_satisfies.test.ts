import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferReturnSatisfies } from "./prefer_return_satisfies.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-return-satisfies",
  preferReturnSatisfies,
  {
    valid: [
      "const make = () => {\n  return { issues, warnings } satisfies Report\n}",
      "const make = () => {\n  const report: Report = { issues, warnings }\n  log(report)\n  return report\n}",
      "const make = () => {\n  const report = { issues, warnings }\n  return report\n}",
      "const make = () => {\n  const report: Report = build()\n  return report\n}",
      "const make = () => {\n  const api: Api = { next: () => api.next }\n  return api\n}",
      "const make = () => {\n  const report: Report = { issues }\n  return other\n}"
    ],
    invalid: [
      {
        code: "const make = () => {\n  const report: Report = { issues, warnings }\n  return report\n}",
        errors: [{ messageId: "satisfies", data: { name: "report", type: "Report" } }]
      },
      {
        code: "function make() {\n  const items: ReadonlyArray<Item> = [first, second]\n  return items\n}",
        errors: [{ messageId: "satisfies", data: { name: "items", type: "ReadonlyArray<Item>" } }]
      }
    ]
  }
)
