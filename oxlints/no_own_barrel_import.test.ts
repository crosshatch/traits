import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noOwnBarrelImport } from "./no_own_barrel_import.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })

tester.run("no-own-barrel-import", noOwnBarrelImport, {
  valid: [
    'import { AllowanceError } from "./AllowanceError.ts"',
    'import { Allowance } from "../Allowance/index.ts"',
    'import { index } from "./indexes.ts"',
    'import * as Allowance from "../index.ts"'
  ],
  invalid: [
    { code: 'import { AllowanceError } from "./index.ts"', errors: [{ messageId: "sibling" }] },
    { code: 'import type { UnpricedPolicy } from "./index.js"', errors: [{ messageId: "sibling" }] },
    { code: 'import { AllowanceError } from "./index"', errors: [{ messageId: "sibling" }] },
    { code: 'import { AllowanceError } from "."', errors: [{ messageId: "sibling" }] },
    { code: 'import { AllowanceError } from "./"', errors: [{ messageId: "sibling" }] }
  ]
})
