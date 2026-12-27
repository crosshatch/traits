import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { unwrapExpression } from "./shared/effect_modules.ts"

const isLength = (node: ESTree.Node): boolean => {
  const expression = unwrapExpression(node)
  return (
    expression.type === "MemberExpression" &&
    !expression.computed &&
    expression.property.type === "Identifier" &&
    expression.property.name === "length"
  )
}

const isZero = (node: ESTree.Node): boolean => node.type === "Literal" && node.value === 0

const comparisons: ReadonlySet<string> = new Set(["===", "!==", "==", "!=", ">", "<", ">=", "<="])

/** Require Effect's emptiness guards over comparing `.length` with zero. */
export const noLengthComparison = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow comparing `.length` with `0`; use Effect's Array and String emptiness guards."
    },
    messages: {
      length:
        "Use `Array.isReadonlyArrayEmpty` / `Array.isReadonlyArrayNonEmpty` for arrays or `String.isEmpty` / `String.isNonEmpty` for strings instead of comparing `.length` with 0. The array guards also narrow to a non-empty array."
    }
  },
  create(context) {
    return {
      BinaryExpression(node) {
        if (
          comparisons.has(node.operator) &&
          ((isLength(node.left) && isZero(node.right)) || (isZero(node.left) && isLength(node.right)))
        ) {
          context.report({ node, messageId: "length" })
        }
      }
    }
  }
})
