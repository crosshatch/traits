import { defineRule } from "vite-plus/lint/plugins"

/** Ban `throw` in favor of typed failures and explicit defects. */
export const noThrowStatement = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow `throw` statements; fail with a typed error, or `Effect.die` for a defect." },
    messages: {
      throwStatement:
        "Return the failure as a value instead of throwing: a typed error with `Effect.fail` or a `Result`, or `Effect.die` for a defect."
    }
  },
  create(context) {
    return {
      ThrowStatement(node) {
        context.report({ node, messageId: "throwStatement" })
      }
    }
  }
})
