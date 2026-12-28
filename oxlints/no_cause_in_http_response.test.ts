import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noCauseInHttpResponse } from "./no_cause_in_http_response.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = { messageId: "leak" }
const imports = 'import { Cause, Effect } from "effect"; import { HttpServerResponse } from "effect/unstable/http";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-cause-in-http-response",
  noCauseInHttpResponse,
  {
    valid: [
      `${imports} HttpServerResponse.text("Internal error");`,
      `${imports} program.pipe(Effect.catchCause((cause) => Effect.logError(Cause.pretty(cause)).pipe(Effect.as(HttpServerResponse.text("Internal error")))));`,
      'new Response("Not found", { status: 404 });',
      `${imports} const message = error.message; HttpServerResponse.text(message);`
    ],
    invalid: [
      { code: `${imports} HttpServerResponse.text(Cause.pretty(cause));`, errors: [error] },
      {
        code: `${imports} program.pipe(Effect.catch((error) => Effect.succeed(new Response(\`Failed: \${error.message}\`))));`,
        errors: [error]
      },
      {
        code: `${imports} program.pipe(Effect.catchCause((cause) => Effect.succeed(HttpServerResponse.json({ error: String(cause) }))));`,
        errors: [error]
      }
    ]
  }
)
