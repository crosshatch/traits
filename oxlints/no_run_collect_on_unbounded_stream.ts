import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  moduleCallName,
  moduleMemberName,
  pipeReceiver,
  unwrapExpression
} from "./shared/effect_modules.ts"

const unboundedSources: ReadonlySet<string> = new Set([
  "fromPubSub",
  "fromPubSubTake",
  "fromQueue",
  "never",
  "repeat",
  "tick"
])

const terminators: ReadonlySet<string> = new Set([
  "interruptWhen",
  "take",
  "takeUntil",
  "takeUntilEffect",
  "takeWhile",
  "takeWhileEffect",
  "timeout",
  "timeoutOrElse"
])

const streamOperation = (node: ESTree.Node, names: EffectModuleNames): string | null =>
  moduleMemberName({ node, names, module: "Stream" }) ?? moduleCallName({ node, names, module: "Stream" })

const terminates = (call: ESTree.CallExpression, names: EffectModuleNames): boolean =>
  Array.some(call.arguments, (step) => {
    const operation = streamOperation(step, names)
    return operation !== null && terminators.has(operation)
  })

const isUnbounded = (node: ESTree.Expression, names: EffectModuleNames): boolean => {
  const expression = unwrapExpression(node)
  if (expression.type !== "CallExpression") {
    return false
  }
  const source = moduleCallName({ node: expression, names, module: "Stream" })
  if (source !== null) {
    return unboundedSources.has(source)
  }
  const receiver = pipeReceiver(expression)
  return receiver !== null && !terminates(expression, names) && isUnbounded(receiver, names)
}

const collectedStream = (node: ESTree.CallExpression, names: EffectModuleNames): ESTree.Expression | null => {
  if (moduleCallName({ node, names, module: "Stream" }) === "runCollect") {
    const [stream] = node.arguments
    return stream === undefined || stream.type === "SpreadElement" ? null : stream
  }
  const receiver = pipeReceiver(node)
  if (receiver === null || terminates(node, names)) {
    return null
  }
  return Array.some(node.arguments, (step) => streamOperation(step, names) === "runCollect") ? receiver : null
}

/** Flag collecting a stream that never ends on its own. */
export const noRunCollectOnUnboundedStream = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow `Stream.runCollect` on an unbounded stream without a terminating operation." },
    messages: {
      unbounded:
        "This stream never ends on its own, so collecting it never completes and grows without bound. Add a terminating operation such as `Stream.take`, or consume it with `Stream.runForEach` or `Stream.runDrain`."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const stream = collectedStream(node, names)
        if (stream !== null && isUnbounded(stream, names)) {
          context.report({ node: stream, messageId: "unbounded" })
        }
      }
    }
  }
})
