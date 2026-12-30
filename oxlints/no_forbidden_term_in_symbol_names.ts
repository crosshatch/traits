import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const FORBIDDEN_SYMBOL_NAME = "shape"

function containsForbiddenSymbolName(name: string): boolean {
  return pipe(name, String.toLowerCase, String.includes(FORBIDDEN_SYMBOL_NAME))
}

/** Return whether an identifier names a statically accessed member owned by another value. */
function isBorrowedMemberName(node: ESTree.Node): boolean {
  const parent = node.parent
  if (parent === null || parent.type !== "MemberExpression") {
    return false
  }
  return parent.property === node && !parent.computed
}

/** Ban the case-insensitive substring "shape" in every JavaScript and TypeScript symbol name. */
export const noForbiddenTermInSymbolNames = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        'Disallow the case-insensitive substring "shape" in JavaScript, TypeScript, private, and JSX symbol names.'
    },
    messages: {
      forbiddenSymbolName:
        'Rename symbol "{{name}}" for its domain role; "shape" describes structure rather than ownership.'
    }
  },
  createOnce(context) {
    const reportForbiddenSymbolName = (node: ESTree.Node & { readonly name: string }) => {
      if (!containsForbiddenSymbolName(node.name) || isBorrowedMemberName(node)) {
        return
      }
      context.report({
        node,
        messageId: "forbiddenSymbolName",
        data: { name: node.name }
      })
    }

    return {
      Identifier: reportForbiddenSymbolName,
      PrivateIdentifier: reportForbiddenSymbolName,
      JSXIdentifier: reportForbiddenSymbolName
    }
  }
})
