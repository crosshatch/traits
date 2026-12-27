import { defineRule } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"
import { enclosingEffectProgram } from "./shared/effect_program.ts"

const cachedEffects: ReadonlySet<string> = new Set(["cached", "cachedInvalidateWithTTL", "cachedWithTTL"])
const cacheConstructors: ReadonlySet<string> = new Set(["make", "makeWith"])

/** Flag caches built inside an `Effect.fn` body, which start empty on every call. */
export const noPerCallCacheConstruction = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow building a cache inside an `Effect.fn` body; build it once in the owning layer." },
    messages: {
      perCall:
        "This cache is built on every call, so it starts empty each time and never hits. Build it once in the layer that owns it and reuse it."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const effect = moduleCallName({ node, names, module: "Effect" })
        const cache = moduleCallName({ node, names, module: "Cache" })
        if (
          ((effect !== null && cachedEffects.has(effect)) || (cache !== null && cacheConstructors.has(cache))) &&
          enclosingEffectProgram(node, names) === "fn"
        ) {
          context.report({ node, messageId: "perCall" })
        }
      }
    }
  }
})
