import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferTaggedErrorHandling } from "./prefer_tagged_error_handling.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester().run("prefer-tagged-error-handling", preferTaggedErrorHandling, {
  valid: [
    'const isNotFound = Predicate.isTagged("NotFound");',
    'if (Predicate.isTagged(result, "Ready")) useReady(result);',
    'Effect.catchTag("NotFound", () => recover);',
    'Effect.catchTag("Wrapper", (error) => Predicate.isTagged(error.reason, "Timeout") ? retry : fail);',
    "Effect.catch((error) => Effect.fail(error));",
    'Effect.catch((error) => items.filter((item) => Predicate.isTagged(item, "Ready")));'
  ],
  invalid: [
    {
      code: 'Effect.catch((error) => Predicate.isTagged(error, "NotFound") ? recover : Effect.fail(error));',
      errors: [{ messageId: "taggedError" }]
    },
    {
      code: 'Effect.catchAll(function (error) { return Predicate.isTagged("NotFound")(error) ? recover : fail; });',
      errors: [{ messageId: "taggedError" }]
    },
    {
      code: 'Effect.catchIf((error) => Predicate.isTagged(error, "NotFound"), () => recover);',
      errors: [{ messageId: "taggedError" }]
    },
    {
      code: 'Effect.catch((error) => Predicate.isTagged(error.reason, "Timeout") ? retry : fail);',
      errors: [{ messageId: "taggedReason" }]
    }
  ]
})
