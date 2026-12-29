import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleMemberName } from "./shared/effect_modules.ts"

export const preferSchemaOptionalKey = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require Schema.optionalKey for optional schema fields, so that a key may be omitted but explicit undefined is not admitted."
    },
    messages: {
      optionalKey:
        "Use `optionalKey` so the key may be omitted without admitting explicit undefined. Where undefined must be admitted, disable this rule on the field with the reason."
    },
    schema: []
  },
  create: (context) => {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      MemberExpression: (node: ESTree.MemberExpression) => {
        if (moduleMemberName({ node, names, module: "Schema" }) === "optional") {
          context.report({ node, messageId: "optionalKey" })
        }
      }
    }
  }
})
