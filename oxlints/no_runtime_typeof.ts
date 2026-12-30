import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const isExistenceProbe = (node: ESTree.UnaryExpression) => {
  const { parent } = node
  if (parent.type !== "BinaryExpression" || !Array.contains(["===", "!==", "==", "!="], parent.operator)) {
    return false
  }
  const other = parent.left === node ? parent.right : parent.left
  return other.type === "Literal" && other.value === "undefined"
}

export const noRuntimeTypeof = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow runtime typeof checks in favor of named predicates and schema decoding." },
    messages: {
      runtimeTypeof:
        "Replace `typeof` with a named check: decode external input with a schema at its boundary, or use a predicate such as `Predicate.isString`, `Predicate.isNumber` or `Predicate.isObject`."
    },
    schema: []
  },
  create: (context) => ({
    UnaryExpression: (node: ESTree.UnaryExpression) => {
      if (node.operator === "typeof" && !isExistenceProbe(node)) {
        context.report({ node, messageId: "runtimeTypeof" })
      }
    }
  })
})
