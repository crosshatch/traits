import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName, unwrapExpression } from "./shared/effect_modules.ts"
import { isTestCode } from "./shared/test_code.ts"

const timeoutText = /tim(?:ed|e)\s*out|timeout|waiting for|gave up/iu

const texts = (node: ESTree.Node): ReadonlyArray<string> => {
  const expression = unwrapExpression(node)
  if (expression.type === "Literal") {
    return Predicate.isString(expression.value) ? [expression.value] : []
  }
  if (expression.type === "TemplateLiteral") {
    return Array.map(expression.quasis, (quasi) => quasi.value.cooked ?? quasi.value.raw)
  }
  if (expression.type === "BinaryExpression" && expression.operator === "+") {
    return [...texts(expression.left), ...texts(expression.right)]
  }
  if (expression.type === "NewExpression" || expression.type === "CallExpression") {
    return Array.flatMap(expression.arguments, texts)
  }
  if (expression.type === "ObjectExpression") {
    return Array.flatMap(expression.properties, (property) =>
      property.type === "Property" ? texts(property.value) : []
    )
  }
  return []
}

/** Flag tests that turn a timeout into a defect with `Effect.die`. */
export const noTimeoutDieInTests = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow `Effect.die` / `dieMessage` for timeouts in tests." },
    messages: {
      die: "`Effect.{{method}}` turns this timeout into a defect, which can surface away from the test that waited. Fail with a typed error instead: `Effect.timeout` fails with `TimeoutError`, and `Effect.timeoutOrElse` maps it to your own."
    }
  },
  create(context) {
    if (!isTestCode(context.filename)) {
      return {}
    }
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const method = moduleCallName({ node, names, module: "Effect" })
        if (
          (method === "die" || method === "dieMessage") &&
          Array.some(Array.flatMap(node.arguments, texts), (text) => timeoutText.test(text))
        ) {
          context.report({ node, messageId: "die", data: { method } })
        }
      }
    }
  }
})
