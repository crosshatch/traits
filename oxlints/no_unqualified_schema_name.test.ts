import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noUnqualifiedSchemaName } from "./no_unqualified_schema_name.ts"

RuleTester.describe = describe
RuleTester.it = it

const schema = 'import { Schema as S } from "effect"\n'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-unqualified-schema-name",
  noUnqualifiedSchemaName,
  {
    valid: [
      `${schema}export const TraitAdoptionOutcome = S.TaggedUnion({ Adopted: {}, Skipped: {} })`,
      `${schema}export const CheckResult = S.Struct({ files: S.Array(S.String) })`,
      `${schema}export const Verdict = S.Literals(["pass", "fail"])`,
      `${schema}const Status = S.Literals(["on", "off"])`,
      `${schema}export const Status = "ready"`,
      `${schema}export const Result = makeResult()`
    ],
    invalid: [
      {
        code: `${schema}export const Outcome = S.TaggedUnion({ Adopted: {}, Skipped: {} })`,
        errors: [{ messageId: "qualify", data: { name: "Outcome" } }]
      },
      {
        code: `${schema}export const Status = S.Literals(["on", "off"]).pipe(S.brand("Status"))`,
        errors: [{ messageId: "qualify", data: { name: "Status" } }]
      },
      {
        code: `${schema}export class Result extends S.Class<Result>("Result")({ ok: S.Boolean }) {}`,
        errors: [{ messageId: "qualify", data: { name: "Result" } }]
      },
      {
        code: "export type Answer = typeof Answer.Type\nexport const Answer = Shared.pipe(withDefaults)",
        errors: [{ messageId: "qualify", data: { name: "Answer" } }]
      }
    ]
  }
)
