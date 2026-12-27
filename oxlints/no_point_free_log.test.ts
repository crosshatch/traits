import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noPointFreeLog } from "./no_point_free_log.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = (logger: string) => ({ messageId: "pointFree", data: { logger } })

tester.run("no-point-free-log", noPointFreeLog, {
  valid: [
    "lines.forEach((line) => console.log(line));",
    'import { Effect } from "effect"; Effect.forEach(lines, (line) => Effect.log(line));',
    "lines.forEach(print);",
    'import { Console, Effect } from "effect"; text.pipe(Effect.flatMap(Console.log));',
    'import { Console, Stream } from "effect"; lines.pipe(Stream.map(Console.log));'
  ],
  invalid: [
    { code: "lines.forEach(console.log);", errors: [error("console.log")] },
    { code: 'import { Array } from "effect"; Array.map(lines, console.error);', errors: [error("console.error")] },
    {
      code: 'import { Effect } from "effect"; Effect.forEach(lines, Effect.logInfo);',
      errors: [error("Effect.logInfo")]
    },
    {
      code: 'import { Console, Effect } from "effect"; Effect.forEach(lines, Console.log);',
      errors: [error("Console.log")]
    }
  ]
})
