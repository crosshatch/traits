import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noGetOrThrow } from "./no_get_or_throw.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = (member: string) => ({ messageId: "getOrThrow", data: { member } })

tester.run("no-get-or-throw", noGetOrThrow, {
  valid: [
    'import { Option } from "effect"; Option.getOrElse(value, () => 0);',
    'import { Option } from "effect"; Option.match(value, { onNone: () => 0, onSome: (n) => n });',
    "record['getOrThrow'];"
  ],
  invalid: [
    { code: 'import { Option } from "effect"; Option.getOrThrow(value);', errors: [error("getOrThrow")] },
    { code: 'import * as R from "effect/Result"; batch.pipe(R.getOrThrow);', errors: [error("getOrThrow")] },
    {
      code: 'import { Option } from "effect"; Option.getOrThrowWith(value, () => new Error("missing"));',
      errors: [error("getOrThrowWith")]
    }
  ]
})
