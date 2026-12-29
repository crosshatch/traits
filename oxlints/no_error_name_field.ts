import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { errorClassFieldKeys } from "./shared/error_class_fields.ts"

export const noErrorNameField = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow a `name` payload field on error classes, where it shadows Error.name." },
    messages: {
      name: "Rename this field after what it identifies, such as `traitName`. A `name` field shadows Error.name, which holds the error type."
    },
    schema: []
  },
  create: (context) => {
    const check = (node: ESTree.Class): void => {
      for (const key of errorClassFieldKeys(node, "name")) {
        context.report({ node: key, messageId: "name" })
      }
    }
    return { ClassDeclaration: check, ClassExpression: check }
  }
})
