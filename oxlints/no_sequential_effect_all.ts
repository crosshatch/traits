import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  keyName,
  moduleCallName,
  moduleMemberName,
  unwrapExpression
} from "./shared/effect_modules.ts"

const option = (options: ESTree.Node | undefined, name: string): ESTree.Node | null =>
  options?.type === "ObjectExpression"
    ? Option.getOrNull(
        Array.findFirst(options.properties, (property) =>
          property.type === "Property" && !property.computed && keyName(property.key) === name
            ? Option.some(property.value)
            : Option.none()
        )
      )
    : null

const isLiteral = (node: ESTree.Node | null, value: boolean | number): boolean =>
  node?.type === "Literal" && node.value === value

const pipedToAsVoid = (node: ESTree.CallExpression, names: EffectModuleNames): boolean => {
  const member = node.parent
  if (
    member?.type !== "MemberExpression" ||
    member.object !== node ||
    member.computed ||
    member.property.type !== "Identifier" ||
    member.property.name !== "pipe" ||
    member.parent?.type !== "CallExpression"
  ) {
    return false
  }
  return Array.some(
    member.parent.arguments,
    (step) => moduleMemberName({ node: step, names, module: "Effect" }) === "asVoid"
  )
}

/** Flag a sequential `Effect.all` over an array literal whose results are discarded. */
export const noSequentialEffectAll = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow a sequential `Effect.all` over listed effects whose results are discarded." },
    messages: {
      sequential:
        "This `Effect.all` runs listed steps one at a time and discards their results. Write the steps in order with `yield*` or `Effect.andThen`; keep `Effect.all` for collecting values or real concurrency."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const [effects, options] = node.arguments
        if (
          moduleCallName({ node, names, module: "Effect" }) !== "all" ||
          effects === undefined ||
          effects.type === "SpreadElement" ||
          unwrapExpression(effects).type !== "ArrayExpression" ||
          !isLiteral(option(options, "concurrency"), 1)
        ) {
          return
        }
        if (isLiteral(option(options, "discard"), true) || pipedToAsVoid(node, names)) {
          context.report({ node, messageId: "sequential" })
        }
      }
    }
  }
})
