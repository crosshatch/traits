import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  moduleCallName,
  moduleMemberName,
  unwrapExpression
} from "./shared/effect_modules.ts"

const isPipeCall = (node: ESTree.CallExpression): boolean => {
  const callee = unwrapExpression(node.callee)
  return (
    (callee.type === "Identifier" && (callee.name === "pipe" || callee.name === "flow")) ||
    (callee.type === "MemberExpression" &&
      !callee.computed &&
      callee.property.type === "Identifier" &&
      callee.property.name === "pipe")
  )
}

const isIgnore = (node: ESTree.Node, names: EffectModuleNames): boolean =>
  moduleMemberName({ node, names, module: "Effect" }) === "ignore"

const isAs = (node: ESTree.Node, names: EffectModuleNames): boolean =>
  moduleCallName({ node, names, module: "Effect" }) === "as"

/** Flag `Effect.ignore` placed directly before `Effect.as` in a pipeline. */
export const noEffectIgnoreThenAs = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow Effect.ignore immediately before Effect.as, where it only hides errors."
    },
    messages: {
      ignoreThenAs:
        "`Effect.as` already replaces the success value, so this `Effect.ignore` only hides errors. Drop it if the Effect cannot fail, or recover from its errors explicitly."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        if (!isPipeCall(node)) {
          return
        }
        Array.forEach(node.arguments, (argument, index) => {
          const next = node.arguments[index + 1]
          if (next !== undefined && isIgnore(argument, names) && isAs(next, names)) {
            context.report({ node: argument, messageId: "ignoreThenAs" })
          }
        })
      }
    }
  }
})
