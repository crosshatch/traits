import { defineRule } from "vite-plus/lint/plugins"

/** Ban `try` statements in favor of capturing throws as values. */
export const noTryCatch = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow `try` statements; capture throwing code with `Effect.try`, `Effect.tryPromise` or `Result.try`."
    },
    messages: {
      tryCatch:
        "Capture the throw as a value instead of a `try` statement: `Effect.try` or `Effect.tryPromise` in Effect code, `Result.try` in synchronous code, with a typed error for failures callers handle."
    }
  },
  create(context) {
    return {
      TryStatement(node) {
        context.report({ node, messageId: "tryCatch" })
      }
    }
  }
})
