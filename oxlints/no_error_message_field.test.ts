import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noErrorMessageField } from "./no_error_message_field.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-error-message-field",
  noErrorMessageField,
  {
    valid: [
      'class MissingHeaderError extends S.TaggedErrorClass<MissingHeaderError>()("MissingHeaderError", { path: S.String }) { override get message() { return "Document requires a header" } }',
      'class MissingHeaderError extends Data.TaggedError("MissingHeaderError")<{ readonly path: string }> {}',
      'class TimeoutError extends Error { override readonly message = "Timed out" }',
      'class Notice extends S.Class<Notice>("Notice")({ message: S.String }) {}',
      'class Journal extends Context.Service<Journal, { readonly message: string }>()("Journal") {}'
    ],
    invalid: [
      {
        code: 'class MissingHeaderError extends S.TaggedErrorClass<MissingHeaderError>()("MissingHeaderError", { path: S.String, message: S.String }) {}',
        errors: [{ messageId: "message" }]
      },
      {
        code: 'class MissingHeaderError extends S.TaggedError<MissingHeaderError>()("MissingHeaderError", { "message": S.String }) {}',
        errors: [{ messageId: "message" }]
      },
      {
        code: 'class MissingHeaderError extends Data.TaggedError("MissingHeaderError")<{ readonly message: string }> {}',
        errors: [{ messageId: "message" }]
      },
      {
        code: "const Failure = class CheckError extends Data.Error<{ readonly message: string }> {}",
        errors: [{ messageId: "message" }]
      }
    ]
  }
)
