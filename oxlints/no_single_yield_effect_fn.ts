import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  moduleCallName,
  moduleMemberName,
  unwrapExpression
} from "./shared/effect_modules.ts"

const wrapperName = (node: ESTree.CallExpression, names: EffectModuleNames): string | null => {
  const callee = unwrapExpression(node.callee)
  const direct = moduleMemberName({ node: callee, names, module: "Effect" })
  if (direct === "fn" || direct === "fnUntraced") {
    return direct
  }
  return moduleCallName({ node: callee, names, module: "Effect" }) === "fn" ? "fn" : null
}

const onlyReturnsYield = (body: ESTree.FunctionBody): boolean => {
  const [statement, ...rest] = body.body
  if (statement?.type !== "ReturnStatement" || Array.isArrayNonEmpty(rest) || statement.argument === null) {
    return false
  }
  const argument = unwrapExpression(statement.argument)
  return argument.type === "YieldExpression" && argument.delegate
}

/** Flag an Effect.fn or Effect.fnUntraced generator that only returns one yielded Effect. */
export const noSingleYieldEffectFn = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow Effect.fn and Effect.fnUntraced generators whose whole body is a single `return yield*`, which sequence nothing."
    },
    messages: {
      fn: "This generator only returns one yielded Effect. Pass `Effect.fn` a plain function that returns that Effect.",
      fnUntraced:
        "This generator only returns one yielded Effect. Use a plain function that returns that Effect instead of `Effect.fnUntraced`."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const [body] = node.arguments
        if (body?.type !== "FunctionExpression" || !body.generator || body.body === null) {
          return
        }
        const wrapper = wrapperName(node, names)
        if (wrapper !== null && onlyReturnsYield(body.body)) {
          context.report({ node: body, messageId: wrapper })
        }
      }
    }
  }
})
