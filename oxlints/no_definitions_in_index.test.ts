import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noDefinitionsInIndex } from "./no_definitions_in_index.ts"

RuleTester.describe = describe
RuleTester.it = it

const filename = "/repo/Allowance/index.ts"
const errors = [{ messageId: "reexport" }]

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-definitions-in-index",
  noDefinitionsInIndex,
  {
    valid: [
      { code: 'export * from "./AllowanceError.ts"', filename },
      { code: 'export * as Balance from "./Balance.ts"', filename },
      { code: 'export type * from "./Dismissal.ts"', filename },
      { code: 'export { Input } from "./Input.ts"', filename },
      { code: 'export * as Dismissal from "./Dismissal/index.ts"', filename },
      { code: 'export const label = "Weekly allowance"', filename: "/repo/Allowance/label.ts" },
      { code: "export const index = 1", filename: "/repo/Allowance/indexes.ts" }
    ],
    invalid: [
      { code: 'export const label = "Weekly allowance"', filename, errors },
      {
        code: 'import { FilePin as Pin } from "../schema/index.ts"\nexport const { FilePin } = Pin',
        filename,
        errors: [...errors, ...errors]
      },
      { code: "const label = 1\nexport { label }", filename, errors: [...errors, ...errors] },
      { code: "export default 1", filename: "/repo/Allowance/index.mts", errors },
      { code: 'export { Input } from "../schema/index.ts"', filename, errors: [{ messageId: "foreign" }] },
      { code: 'export * from "effect"', filename, errors: [{ messageId: "foreign" }] }
    ]
  }
)
