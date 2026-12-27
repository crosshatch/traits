import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"

const pluralModules = ["Effect", "Stream"] as const

export const preferPluralTagHandlers = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require catchTags and Match.tags with an object of handlers instead of single-tag catchTag and Match.tag."
    },
    messages: {
      catchTags:
        "Use `{{module}}.catchTags({ Tag: handler })` instead of `{{module}}.catchTag`, even for a single tag.",
      matchTags:
        "Use `Match.tags({ Tag: handler })` for a single tag. Keep `Match.tag` only to give two or more tags one shared handler."
    },
    schema: []
  },
  create: (context) => {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression: (node: ESTree.CallExpression) => {
        for (const module of pluralModules) {
          if (moduleCallName({ node, names, module }) === "catchTag") {
            context.report({ node, messageId: "catchTags", data: { module } })
            return
          }
        }
        if (moduleCallName({ node, names, module: "Match" }) === "tag" && node.arguments.length === 2) {
          context.report({ node, messageId: "matchTags" })
        }
      }
    }
  }
})
