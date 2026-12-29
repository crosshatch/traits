import { defineRule, type ESTree } from "vite-plus/lint/plugins"

export const noReturnTypeOfFunction = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow deriving a type from a function with ReturnType<typeof fn>." },
    messages: {
      named:
        "Model the value as a named type or schema, have the function return it, and reference that name instead of `ReturnType<typeof fn>`."
    },
    schema: []
  },
  create: (context) => ({
    TSTypeReference: (node: ESTree.TSTypeReference) => {
      if (
        node.typeName.type === "Identifier" &&
        node.typeName.name === "ReturnType" &&
        node.typeArguments?.params[0]?.type === "TSTypeQuery"
      ) {
        context.report({ node, messageId: "named" })
      }
    }
  })
})
