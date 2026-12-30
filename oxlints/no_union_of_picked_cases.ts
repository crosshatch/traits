import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"

const memberName = (node: ESTree.Node): string | null =>
  node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" ? node.property.name : null

const isPickedCase = (node: ESTree.Node | null): boolean =>
  node !== null && node.type === "MemberExpression" && memberName(node) !== null && memberName(node.object) === "cases"

export const noUnionOfPickedCases = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow Schema unions assembled from the individual cases of another tagged union." },
    messages: {
      nest: "Define this subset as its own `S.TaggedUnion` and have a case of the enclosing tagged union hold it in a field instead of picking `.cases` members into `S.Union`."
    },
    schema: []
  },
  create: (context) => {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression: (node: ESTree.CallExpression) => {
        const [members] = node.arguments
        if (moduleCallName({ node, names, module: "Schema" }) !== "Union" || members?.type !== "ArrayExpression") {
          return
        }
        if (Array.some(members.elements, isPickedCase)) {
          context.report({ node, messageId: "nest" })
        }
      }
    }
  }
})
