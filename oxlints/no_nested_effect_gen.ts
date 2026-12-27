import { defineRule } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"
import { enclosingFunction } from "./shared/effect_program.ts"

/** Flag `yield* Effect.gen(...)` directly inside another Effect program's generator. */
export const noNestedEffectGen = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow yielding an `Effect.gen` directly inside another Effect program." },
    messages: {
      nested:
        "This `Effect.gen` is yielded directly inside another Effect program. Inline its steps into the outer generator."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        if (
          moduleCallName({ node, names, module: "Effect" }) === "gen" &&
          node.parent?.type === "YieldExpression" &&
          node.parent.delegate &&
          (enclosingFunction(node, names)?.kind ?? null) !== null
        ) {
          context.report({ node, messageId: "nested" })
        }
      }
    }
  }
})
