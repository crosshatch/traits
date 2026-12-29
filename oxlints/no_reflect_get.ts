import { defineRule } from "vite-plus/lint/plugins"

import { isGlobalReflectMethodCall } from "./shared/is_global_reflect_method_call.ts"

/** Ban Reflect.get, which bypasses ordinary property access and useful type evidence. */
export const noReflectGet = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow Reflect.get; use typed property access or parse dynamic input into a domain type."
    },
    messages: {
      reflectGet:
        "Replace `Reflect.get` with typed property access. Parse dynamic input into a named domain type before reading it."
    }
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        if (node.callee.type === "Super" || node.callee.type === "V8IntrinsicExpression") {
          return
        }
        if (isGlobalReflectMethodCall({ sourceCode: context.sourceCode, callee: node.callee, methodName: "get" })) {
          context.report({ node, messageId: "reflectGet" })
        }
      }
    }
  }
})
