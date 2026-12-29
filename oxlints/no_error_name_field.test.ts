import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noErrorNameField } from "./no_error_name_field.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run("no-error-name-field", noErrorNameField, {
  valid: [
    'class TraitNotFoundError extends S.TaggedErrorClass<TraitNotFoundError>()("TraitNotFoundError", { traitName: S.String }) {}',
    'class TraitNotFoundError extends Data.TaggedError("TraitNotFoundError")<{ readonly traitName: string }> {}',
    'class TimeoutError extends Error { override readonly name = "TimeoutError" }',
    'class Trait extends S.Class<Trait>("Trait")({ name: S.String }) {}',
    'class Journal extends Context.Service<Journal, { readonly name: string }>()("Journal") {}',
    'class LookupError extends S.TaggedErrorClass<LookupError>()("LookupError", { [name]: S.String }) {}'
  ],
  invalid: [
    {
      code: 'class TraitNotFoundError extends S.TaggedErrorClass<TraitNotFoundError>()("TraitNotFoundError", { name: S.String }) {}',
      errors: [{ messageId: "name" }]
    },
    {
      code: 'class TraitNotFoundError extends S.TaggedError<TraitNotFoundError>()("TraitNotFoundError", { "name": S.String }) {}',
      errors: [{ messageId: "name" }]
    },
    {
      code: 'class TraitNotFoundError extends Data.TaggedError("TraitNotFoundError")<{ readonly name: string }> {}',
      errors: [{ messageId: "name" }]
    },
    {
      code: "const Failure = class LookupError extends Data.Error<{ readonly name: string }> {}",
      errors: [{ messageId: "name" }]
    }
  ]
})
