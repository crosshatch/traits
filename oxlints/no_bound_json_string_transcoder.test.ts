import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noBoundJsonStringTranscoder } from "./no_bound_json_string_transcoder.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester().run("no-bound-json-string-transcoder", noBoundJsonStringTranscoder, {
  valid: [
    { filename: "value.ts", code: "const feedback = yield* pipe(insight, JsonString.encode(S.String));" },
    { filename: "value.ts", code: "const encodeAll = JsonString.encode(S.Array(Entry));" },
    { filename: "value.ts", code: "const encodeConfig = JsonString.encode(S.toEncoded(TraitsConfig));" },
    { filename: "value.ts", code: "const text = JsonString.encode(Entry)(entry);" },
    { filename: "value.ts", code: "const encode = Other.encode(Entry);" }
  ],
  invalid: [
    {
      filename: "value.ts",
      code: "const encodeInsight = JsonString.encode(S.String);",
      errors: [{ messageId: "bound", data: { name: "encodeInsight", method: "encode", schema: "S.String" } }]
    },
    {
      filename: "value.ts",
      code: "const decodeEntry = JsonString.decode(JournalEntry);",
      errors: [{ messageId: "bound", data: { name: "decodeEntry", method: "decode", schema: "JournalEntry" } }]
    },
    {
      filename: "value.ts",
      code: "let decode = JsonString.decode(S.JsonObject);",
      errors: [{ messageId: "bound" }]
    }
  ]
})
