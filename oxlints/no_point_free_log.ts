import { Array } from "effect"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  moduleMemberName,
  unwrapExpression,
  unwrapNode
} from "./shared/effect_modules.ts"

const indexedIterators: ReadonlySet<string> = new Set(["flatMap", "forEach", "map"])
const consoleMethods: ReadonlySet<string> = new Set(["debug", "error", "info", "log", "trace", "warn"])
const effectLoggers: ReadonlySet<string> = new Set([
  "log",
  "logDebug",
  "logError",
  "logFatal",
  "logInfo",
  "logTrace",
  "logWarning"
])

const memberName = (node: ESTree.Node): string | null =>
  node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" ? node.property.name : null

const loggerName = (node: ESTree.Node, names: EffectModuleNames): string | null => {
  const expression = unwrapNode(node)
  const method = memberName(expression)
  if (method === null || expression.type !== "MemberExpression") {
    return null
  }
  if (expression.object.type === "Identifier" && expression.object.name === "console" && consoleMethods.has(method)) {
    return `console.${method}`
  }
  if (moduleMemberName({ node: expression, names, module: "Console" }) !== null && consoleMethods.has(method)) {
    return `Console.${method}`
  }
  return moduleMemberName({ node: expression, names, module: "Effect" }) !== null && effectLoggers.has(method)
    ? `Effect.${method}`
    : null
}

const passesIndex = (callee: ESTree.Node, names: EffectModuleNames): boolean => {
  if (callee.type !== "MemberExpression" || callee.object.type !== "Identifier") {
    return true
  }
  const receiver = callee.object.name
  if (names.get("Effect")?.has(receiver) ?? false) {
    return memberName(callee) === "forEach"
  }
  return !Array.some(Array.fromIterable(names.values()), (locals) => locals.has(receiver))
}

/** Ban handing a logger point-free to an iterator that also passes the index. */
export const noPointFreeLog = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow passing a logger point-free to `forEach`, `map` or `flatMap`, which also pass the index."
    },
    messages: {
      pointFree:
        "`{{logger}}` logs every argument, so passed point-free here it also logs the index (and array). Wrap it: `(item) => {{logger}}(item)`."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const callee = unwrapExpression(node.callee)
        const iterator = memberName(callee)
        if (iterator === null || !indexedIterators.has(iterator) || !passesIndex(callee, names)) {
          return
        }
        for (const argument of Array.filter(node.arguments, (item) => item.type !== "SpreadElement")) {
          const logger = loggerName(argument, names)
          if (logger !== null) {
            context.report({ node: argument, messageId: "pointFree", data: { logger } })
          }
        }
      }
    }
  }
})
