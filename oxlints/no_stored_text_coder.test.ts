import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noStoredTextCoder } from "./no_stored_text_coder.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester().run("no-stored-text-coder", noStoredTextCoder, {
  valid: [
    { filename: "value.ts", code: "const bytes = new TextEncoder().encode(text);" },
    { filename: "value.ts", code: 'const text = new TextDecoder("utf-8").decode(bytes);' },
    { filename: "value.ts", code: "const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);" },
    { filename: "value.ts", code: "const written = new TextEncoder().encodeInto(text, target);" },
    { filename: "value.ts", code: "const encoder = new Encoder();" }
  ],
  invalid: [
    {
      filename: "value.ts",
      code: "const encoder = new TextEncoder();\nconst bytes = encoder.encode(text);",
      errors: [{ messageId: "stored", data: { name: "TextEncoder", method: "encode" } }]
    },
    {
      filename: "value.ts",
      code: "const decoder = new TextDecoder();",
      errors: [{ messageId: "stored", data: { name: "TextDecoder", method: "decode" } }]
    },
    {
      filename: "value.ts",
      code: "class Reader { private readonly decoder = new TextDecoder() }",
      errors: [{ messageId: "stored" }]
    },
    {
      filename: "value.ts",
      code: "read(stream, new TextDecoder());",
      errors: [{ messageId: "stored" }]
    },
    {
      filename: "value.ts",
      code: "const encode = new TextEncoder().encode;",
      errors: [{ messageId: "stored" }]
    }
  ]
})
