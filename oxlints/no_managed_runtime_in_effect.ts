import { defineRule } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"
import { enclosingEffectProgram } from "./shared/effect_program.ts"

/** Ban building a ManagedRuntime from inside an Effect program. */
export const noManagedRuntimeInEffect = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow `ManagedRuntime.make` inside an Effect program." },
    messages: {
      runtime:
        "A `ManagedRuntime` belongs at a boundary outside Effect. Inside an Effect program, provide layers to the effect or use the current context."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        if (
          moduleCallName({ node, names, module: "ManagedRuntime" }) === "make" &&
          enclosingEffectProgram(node, names) !== null
        ) {
          context.report({ node, messageId: "runtime" })
        }
      }
    }
  }
})
