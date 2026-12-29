import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const coders: ReadonlySet<string> = new Set(["TextEncoder", "TextDecoder"])

export const noStoredTextCoder = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Construct TextEncoder and TextDecoder where they are used instead of storing, caching or passing an instance."
    },
    messages: {
      stored:
        "Call a method on `new {{name}}()` where the text is converted, e.g. `new {{name}}().{{method}}(value)`, instead of keeping the instance."
    }
  },
  createOnce(context) {
    return {
      NewExpression(node: ESTree.NewExpression) {
        if (node.callee.type !== "Identifier" || !coders.has(node.callee.name)) {
          return
        }
        const member = node.parent
        if (
          member.type === "MemberExpression" &&
          member.object === node &&
          member.parent.type === "CallExpression" &&
          member.parent.callee === member
        ) {
          return
        }
        context.report({
          node,
          messageId: "stored",
          data: { name: node.callee.name, method: node.callee.name === "TextEncoder" ? "encode" : "decode" }
        })
      }
    }
  }
})
