import { defineRule } from "vite-plus/lint/plugins"

import { isGlobalReflectMethodCall } from "./shared/is_global_reflect_method_call.ts"

/** Ban Reflect.apply, which bypasses ordinary typed function calls. */
export const noReflectApply = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow Reflect.apply; call typed functions directly or model dynamic dispatch behind an interface."
    },
    messages: {
      reflectApply:
        "Replace `Reflect.apply` with a typed function call. Model dynamic dispatch behind a named interface."
    }
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        if (node.callee.type === "Super" || node.callee.type === "V8IntrinsicExpression") {
          return
        }
        if (isGlobalReflectMethodCall({ sourceCode: context.sourceCode, callee: node.callee, methodName: "apply" })) {
          context.report({ node, messageId: "reflectApply" })
        }
      }
    }
  }
})
