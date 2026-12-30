import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  isFunction,
  moduleCallName,
  returnedExpressions,
  unwrapExpression
} from "./shared/effect_modules.ts"

const blanketCatches: ReadonlySet<string> = new Set(["catch", "catchCause"])
const defaultProducers: ReadonlySet<string> = new Set(["succeed", "sync"])

const producesDefault = (expression: ESTree.Expression, names: EffectModuleNames): boolean => {
  const producer = moduleCallName({ node: unwrapExpression(expression), names, module: "Effect" })
  return producer !== null && defaultProducers.has(producer)
}

/** Flag blanket Effect.catch/catchCause handlers that replace every failure with a constant default. */
export const noBlanketCatchDefault = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow Effect.catch and Effect.catchCause handlers that only return Effect.succeed or Effect.sync, which silently swallow every error."
    },
    messages: {
      blanketDefault:
        "This `Effect.{{operator}}` replaces every failure with a default value, so unexpected errors disappear. Recover from the specific failures with `Effect.catchTag` or `Effect.catchTags`, and let the rest propagate."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const operator = moduleCallName({ node, names, module: "Effect" })
        if (operator === null || !blanketCatches.has(operator)) {
          return
        }
        const handler = Option.getOrUndefined(Array.last(node.arguments))
        if (handler === undefined || !isFunction(handler)) {
          return
        }
        const returned = returnedExpressions(handler)
        if (
          Array.isReadonlyArrayNonEmpty(returned) &&
          Array.every(returned, (expression) => producesDefault(expression, names))
        ) {
          context.report({ node, messageId: "blanketDefault", data: { operator } })
        }
      }
    }
  }
})
