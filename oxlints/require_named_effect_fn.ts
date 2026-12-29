import { defineRule } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, isFunction, moduleCallName, unwrapExpression } from "./shared/effect_modules.ts"

/** Require `Effect.fn` to name its span. */
export const requireNamedEffectFn = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Require a span name for `Effect.fn`, so each call gets a stable trace name."
    },
    messages: {
      unnamed:
        'Name this operation with `Effect.fn("Module.operation")` for stable tracing and diagnostics, or use `Effect.fnUntraced` when it needs no span.'
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const [first] = node.arguments
        if (
          moduleCallName({ node, names, module: "Effect" }) === "fn" &&
          first !== undefined &&
          isFunction(unwrapExpression(first))
        ) {
          context.report({ node, messageId: "unnamed" })
        }
      }
    }
  }
})
