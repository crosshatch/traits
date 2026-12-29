import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { requireErrorClassSuffix } from "./require_error_class_suffix.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "require-error-class-suffix",
  requireErrorClassSuffix,
  {
    valid: [
      'class UserNotFoundError extends S.TaggedError<UserNotFoundError>()("UserNotFoundError", { id: S.String }) {}',
      'class UserNotFoundError extends Data.TaggedError("UserNotFoundError")<{ readonly id: string }> {}',
      "class ParseError extends Data.Error<{ readonly input: string }> {}",
      "class TimeoutError extends Error {}",
      'class User extends S.Class<User>("User")({ id: S.String }) {}',
      'class Journal extends Context.Service<Journal, Members>()("Journal") {}'
    ],
    invalid: [
      {
        code: 'class UserNotFound extends S.TaggedError<UserNotFound>()("UserNotFound", { id: S.String }) {}',
        errors: [{ messageId: "suffix", data: { name: "UserNotFound" } }]
      },
      {
        code: 'class UserNotFoundError extends S.TaggedError<UserNotFoundError>()("UserNotFound", { id: S.String }) {}',
        errors: [{ messageId: "tag", data: { name: "UserNotFoundError", tag: "UserNotFound" } }]
      },
      {
        code: 'class MissingUserError extends Data.TaggedError("UserMissing")<{ readonly id: string }> {}',
        errors: [{ messageId: "tag", data: { name: "MissingUserError", tag: "UserMissing" } }]
      },
      { code: "class Timeout extends Error {}", errors: [{ messageId: "suffix", data: { name: "Timeout" } }] },
      {
        code: "const Failure = class Failed extends Data.Error<{ readonly input: string }> {}",
        errors: [{ messageId: "suffix", data: { name: "Failed" } }]
      }
    ]
  }
)
