import { defineRule } from "vite-plus/lint/plugins"

import { resolveIdentifier } from "./shared/effect_modules.ts"

/** Ban locale-dependent string ordering. */
export const noLocaleCompare = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow `localeCompare` and `Intl.Collator`, which order strings by the process locale." },
    messages: {
      locale:
        "`{{used}}` orders strings by the process locale, so results differ between machines. Use `String.Order` (code-unit order)."
    }
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (node.computed || node.property.type !== "Identifier") {
          return
        }
        if (node.property.name === "localeCompare") {
          context.report({ node, messageId: "locale", data: { used: "localeCompare" } })
        } else if (
          node.property.name === "Collator" &&
          node.object.type === "Identifier" &&
          node.object.name === "Intl" &&
          (resolveIdentifier(context.sourceCode, node.object)?.defs.length ?? 0) === 0
        ) {
          context.report({ node, messageId: "locale", data: { used: "Intl.Collator" } })
        }
      }
    }
  }
})
