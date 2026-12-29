import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName, unwrapExpression } from "./shared/effect_modules.ts"

const isModuleLevel = (node: ESTree.VariableDeclarator): boolean => {
  const scope = node.parent.parent?.type
  return scope === "Program" || scope === "ExportNamedDeclaration"
}

export const noSchemaGuardConstant = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow module-level constants that only hold a schema type guard." },
    messages: {
      inline:
        "Write the guard as `S.is(Schema)(value)` where it is used instead of binding it to a module-level constant."
    },
    schema: []
  },
  create: (context) => {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      VariableDeclarator: (node: ESTree.VariableDeclarator) => {
        if (node.init === null || !isModuleLevel(node)) {
          return
        }
        if (moduleCallName({ node: unwrapExpression(node.init), names, module: "Schema" }) === "is") {
          context.report({ node, messageId: "inline" })
        }
      }
    }
  }
})
