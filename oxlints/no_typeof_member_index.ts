import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { resolveVariable } from "./shared/resolve_variable.ts"

const unwrapType = (type: ESTree.TSType): ESTree.TSType => {
  let current = type
  while (current.type === "TSParenthesizedType") {
    current = current.typeAnnotation
  }
  return current
}

export const noTypeofMemberIndex = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow typing a value by indexing the typeof of an imported module or binding with member names, or the typeof of any binding with number."
    },
    messages: {
      element:
        "Reference a named element type instead of extracting it from `typeof {{name}}`, declaring one when none exists.",
      named:
        "Export a named type for these members from the module that defines them and reference it instead of indexing `typeof {{name}}`."
    },
    schema: []
  },
  create: (context) => ({
    TSIndexedAccessType: (node: ESTree.TSIndexedAccessType) => {
      const object = unwrapType(node.objectType)
      if (object.type !== "TSTypeQuery" || object.exprName.type !== "Identifier") {
        return
      }
      if (unwrapType(node.indexType).type === "TSNumberKeyword") {
        context.report({ node, messageId: "element", data: { name: object.exprName.name } })
        return
      }
      const variable = resolveVariable(context.sourceCode, object.exprName)
      if (variable?.defs[0]?.type === "ImportBinding") {
        context.report({ node, messageId: "named", data: { name: object.exprName.name } })
      }
    }
  })
})
