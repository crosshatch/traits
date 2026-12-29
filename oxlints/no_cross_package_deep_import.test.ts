import Path from "node:path"

import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noCrossPackageDeepImport } from "./no_cross_package_deep_import.ts"

RuleTester.describe = describe
RuleTester.it = it

const root = Path.resolve(import.meta.dirname, "..")
const inOpencode = Path.join(root, "packages/@traits/opencode/server.ts")

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-cross-package-deep-import",
  noCrossPackageDeepImport,
  {
    valid: [
      {
        code: 'import { Report } from "../../../Report/index.ts"',
        filename: Path.join(root, "packages/traits/Cli/commands/check/check.ts")
      },
      { code: 'import { check } from "traits"', filename: inOpencode },
      { code: 'import { Atom } from "effect/reactivity"', filename: inOpencode },
      { code: 'import { helper } from "./src/helper.ts"', filename: inOpencode }
    ],
    invalid: [
      {
        code: 'import { check } from "../../traits/Check/index.ts"',
        filename: inOpencode,
        errors: [{ messageId: "leaves", data: { name: "traits" } }]
      },
      {
        code: 'export * from "../../traits/Check/index.ts"',
        filename: inOpencode,
        errors: [{ messageId: "leaves", data: { name: "traits" } }]
      },
      {
        code: 'import { check } from "traits/dist/Check/index.js"',
        filename: inOpencode,
        errors: [{ messageId: "internal" }]
      },
      { code: 'import { x } from "@scope/pkg/src/x.ts"', filename: inOpencode, errors: [{ messageId: "internal" }] }
    ]
  }
)
