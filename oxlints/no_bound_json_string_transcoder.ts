import { defineRule, type ESTree } from "vite-plus/lint/plugins"

export const noBoundJsonStringTranscoder = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Write JsonString.encode(schema) and JsonString.decode(schema) inline for a named schema instead of binding the transcoder to a constant."
    },
    messages: {
      bound:
        "JsonString caches transcoders by schema, so write `JsonString.{{method}}({{schema}})` inline at each use instead of binding it to `{{name}}`."
    }
  },
  createOnce(context) {
    return {
      VariableDeclarator(node: ESTree.VariableDeclarator) {
        const { id, init } = node
        if (id.type !== "Identifier" || init?.type !== "CallExpression") {
          return
        }
        const { callee } = init
        const [schema] = init.arguments
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.object.type !== "Identifier" ||
          callee.object.name !== "JsonString" ||
          callee.property.type !== "Identifier" ||
          (callee.property.name !== "encode" && callee.property.name !== "decode") ||
          (schema?.type !== "Identifier" && schema?.type !== "MemberExpression")
        ) {
          return
        }
        context.report({
          node,
          messageId: "bound",
          data: { name: id.name, method: callee.property.name, schema: context.sourceCode.getText(schema) }
        })
      }
    }
  }
})
