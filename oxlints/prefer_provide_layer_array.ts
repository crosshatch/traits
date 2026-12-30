import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  moduleCallName,
  unwrapExpression
} from "./shared/effect_modules.ts"

const mergeName = (argument: ESTree.Argument, names: EffectModuleNames): string | null => {
  if (argument.type === "SpreadElement") {
    return null
  }
  const node = unwrapExpression(argument)
  const name = moduleCallName({ node, names, module: "Layer" })
  if (name === "mergeAll") {
    return name
  }
  return name === "merge" && node.type === "CallExpression" && node.arguments.length === 2 ? name : null
}

/** Flag layers merged only to be provided, which `provide` does itself when given an array. */
export const preferProvideLayerArray = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require an array of layers in Effect.provide and Layer.provide instead of a Layer.mergeAll or Layer.merge call written in place."
    },
    messages: {
      array:
        "`{{module}}.provide` merges an array of layers itself. Pass the layers as an array instead of `Layer.{{merge}}(...)`."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const module = Array.findFirst(
          ["Effect", "Layer"] as const,
          (candidate) => moduleCallName({ node, names, module: candidate }) === "provide"
        )
        if (module._tag === "None") {
          return
        }
        for (const argument of node.arguments) {
          const merge = mergeName(argument, names)
          if (merge !== null) {
            context.report({ node: argument, messageId: "array", data: { module: module.value, merge } })
          }
        }
      }
    }
  }
})
