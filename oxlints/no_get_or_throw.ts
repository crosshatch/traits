import { defineRule } from "vite-plus/lint/plugins"

const unwrappers: ReadonlySet<string> = new Set(["getOrThrow", "getOrThrowWith"])

/** Ban unwrapping an Option or Result by throwing on the missing case. */
export const noGetOrThrow = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow `getOrThrow` and `getOrThrowWith`, which turn a typed missing case into a thrown defect."
    },
    messages: {
      getOrThrow:
        "`{{member}}` throws on the missing case that the type made explicit. Handle it with `match`, `getOrElse` or `map`, or lift it into a typed failure."
    }
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (!node.computed && node.property.type === "Identifier" && unwrappers.has(node.property.name)) {
          context.report({ node, messageId: "getOrThrow", data: { member: node.property.name } })
        }
      }
    }
  }
})
