import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noTryCatch } from "./no_try_catch.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = { messageId: "tryCatch" }

tester.run("no-try-catch", noTryCatch, {
  valid: [
    'import { Result } from "effect"; const valid = Result.isSuccess(Result.try(() => new RegExp(source)));',
    'import { Effect } from "effect"; const parsed = Effect.try({ try: () => JSON.parse(text), catch: (cause) => new ParseError({ cause }) });'
  ],
  invalid: [
    { code: "try { run(); } catch { recover(); }", errors: [error] },
    { code: "try { run(); } finally { cleanup(); }", errors: [error] },
    { code: "async function f() { try { await run(); } catch (cause) { log(cause); } }", errors: [error] }
  ]
})
