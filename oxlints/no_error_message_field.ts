import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { errorClassFieldKeys } from "./shared/error_class_fields.ts"

export const noErrorMessageField = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow a `message` payload field on error classes; the class derives its message from its fields."
    },
    messages: {
      message:
        "Define the message on the class with `override get message()`, built from the fields that differ between failures, instead of a `message` field each caller fills in."
    },
    schema: []
  },
  create: (context) => {
    const check = (node: ESTree.Class): void => {
      for (const key of errorClassFieldKeys(node, "message")) {
        context.report({ node: key, messageId: "message" })
      }
    }
    return { ClassDeclaration: check, ClassExpression: check }
  }
})
