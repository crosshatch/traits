import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { restrictDisableComments } from "./restrict_disable_comments.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "restrict-disable-comments",
  restrictDisableComments,
  {
    valid: [
      "// oxlint-disable-next-line effecttsgo/return-effect-in-gen -- The inner Effect is the result.\nconst x = 1",
      "const x = 1 // eslint-disable-line no-console -- Printed for the user.",
      "/* oxlint-disable no-console -- A CLI entry point. */\nconst x = 1",
      "// oxlint-disable-next-line no-console, no-plusplus -- Both are needed here.\nconst x = 1",
      "// This mentions oxlint-disable-next-line typescript/no-unsafe-type-assertion in prose.\nconst x = 1",
      "// A plain comment.\nconst x = 1"
    ],
    invalid: [
      { code: "// oxlint-disable-next-line\nconst x = 1", errors: [{ messageId: "unnamed" }] },
      { code: "/* eslint-disable */\nconst x = 1", errors: [{ messageId: "unnamed" }] },
      { code: "// oxlint-disable-next-line -- just this once\nconst x = 1", errors: [{ messageId: "unnamed" }] },
      { code: "// oxlint-disable-next-line no-console\nconst x = 1", errors: [{ messageId: "unreasoned" }] },
      { code: "/* oxlint-disable no-console */\nconst x = 1", errors: [{ messageId: "unreasoned" }] },
      { code: "// oxlint-disable-next-line no-console --\nconst x = 1", errors: [{ messageId: "unreasoned" }] },
      {
        code: "// oxlint-disable-next-line custom/no-chained-type-assertions -- Needed.\nconst x = y as unknown as Z",
        errors: [{ messageId: "typeAssertion" }]
      },
      {
        code: "const x = y as Z // eslint-disable-line @typescript-eslint/consistent-type-assertions -- Needed.",
        errors: [{ messageId: "typeAssertion" }]
      },
      {
        code: "// oxlint-disable-next-line effecttsgo/unsafe-effect-type-assertion\nconst x = 1",
        errors: [{ messageId: "unreasoned" }, { messageId: "typeAssertion" }]
      }
    ]
  }
)
