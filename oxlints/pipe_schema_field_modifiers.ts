import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"

const modifiers: ReadonlySet<string> = new Set(["optionalKey", "optional", "NullOr", "UndefinedOr"])

export const pipeSchemaFieldModifiers = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require Schema field modifiers to be applied through the field schema's pipe method." },
    messages: {
      pipe: "Apply `{{modifier}}` through the field schema's `.pipe` method, as in `Field.pipe(S.{{modifier}})`."
    },
    schema: []
  },
  create: (context) => {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression: (node: ESTree.CallExpression) => {
        if (node.parent.type !== "Property" || node.parent.value !== node) {
          return
        }
        const modifier = moduleCallName({ node, names, module: "Schema" })
        if (modifier !== null && modifiers.has(modifier)) {
          context.report({ node, messageId: "pipe", data: { modifier } })
        }
      }
    }
  }
})
