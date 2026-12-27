import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  isFunction,
  moduleCallName,
  resolveIdentifier,
  returnedExpressions,
  unwrapExpression,
  unwrapNode
} from "./shared/effect_modules.ts"

const isWithin = (node: ESTree.Node, ancestor: ESTree.Node): boolean => {
  let current: ESTree.Node | null = node
  while (current !== null) {
    if (current === ancestor) {
      return true
    }
    current = current.parent
  }
  return false
}

/** Flag `Effect.acquireRelease` whose acquire hands back a resource that already exists. */
export const noEagerAcquire = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require `Effect.acquireRelease` to construct its resource inside the acquire effect." },
    messages: {
      eager:
        "This acquire returns a resource created before it runs, so an interruption in between leaks it. Build the resource inside acquire, as in `Effect.sync(() => new Resource())` or `Effect.tryPromise`."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    const existsOutside = (node: ESTree.Node, thunk: ESTree.Node): boolean => {
      const expression = unwrapNode(node)
      if (expression.type === "ThisExpression") {
        return true
      }
      if (expression.type === "MemberExpression") {
        return expression.object.type !== "Super" && existsOutside(expression.object, thunk)
      }
      if (expression.type !== "Identifier") {
        return false
      }
      const definition = resolveIdentifier(context.sourceCode, expression)?.defs[0]
      return definition === undefined || !isWithin(definition.node, thunk)
    }
    const isEager = (acquire: ESTree.Expression): boolean => {
      const member = moduleCallName({ node: acquire, names, module: "Effect" })
      if (member === "succeed") {
        return true
      }
      if (member !== "sync" || acquire.type !== "CallExpression") {
        return false
      }
      const [thunk] = acquire.arguments
      if (thunk === undefined || thunk.type === "SpreadElement") {
        return false
      }
      const lazy = unwrapExpression(thunk)
      const returned = isFunction(lazy) ? returnedExpressions(lazy) : []
      return returned.length === 1 && returned[0] !== undefined && existsOutside(returned[0], lazy)
    }
    return {
      CallExpression(node) {
        const [acquire] = node.arguments
        if (
          moduleCallName({ node, names, module: "Effect" }) === "acquireRelease" &&
          acquire !== undefined &&
          acquire.type !== "SpreadElement" &&
          isEager(unwrapExpression(acquire))
        ) {
          context.report({ node: acquire, messageId: "eager" })
        }
      }
    }
  }
})
