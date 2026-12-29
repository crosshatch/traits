import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const isTagSignature = (member: ESTree.Node): boolean =>
  member.type === "TSPropertySignature" &&
  ((member.key.type === "Identifier" && member.key.name === "_tag") ||
    (member.key.type === "Literal" && member.key.value === "_tag"))

export const preferExtractTag = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require Types.ExtractTag to select a member of a `_tag`-discriminated union." },
    messages: {
      extractTag:
        'Select the member with `Types.ExtractTag<Union, "Tag">` from effect instead of `Extract` with a `{ _tag }` object type.'
    },
    schema: []
  },
  create: (context) => ({
    TSTypeReference: (node: ESTree.TSTypeReference) => {
      if (node.typeName.type !== "Identifier" || node.typeName.name !== "Extract") {
        return
      }
      const selector = node.typeArguments?.params[1]
      if (selector?.type !== "TSTypeLiteral" || selector.members.length !== 1) {
        return
      }
      const [member] = selector.members
      if (member !== undefined && isTagSignature(member)) {
        context.report({ node, messageId: "extractTag" })
      }
    }
  })
})
