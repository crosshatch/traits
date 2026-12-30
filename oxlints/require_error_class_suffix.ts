import { pipe } from "effect/Function"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { unwrapExpression } from "./shared/effect_modules.ts"

interface ErrorBase {
  readonly name: string
  readonly tag: string | null
}

const firstStringArgument = (call: ESTree.CallExpression): string | null => {
  const [first] = call.arguments
  return first?.type === "Literal" && Predicate.isString(first.value) ? first.value : null
}

const errorBase = (superClass: ESTree.Expression): ErrorBase | null => {
  let current = unwrapExpression(superClass)
  let tag: string | null = null
  while (current.type === "CallExpression") {
    tag ??= firstStringArgument(current)
    current = unwrapExpression(current.callee)
  }
  if (current.type === "Identifier") {
    return { name: current.name, tag }
  }
  if (current.type === "MemberExpression" && !current.computed && current.property.type === "Identifier") {
    return { name: current.property.name, tag }
  }
  return null
}

const isErrorBase = (name: string): boolean =>
  pipe(name, String.endsWith("Error")) || pipe(name, String.endsWith("ErrorClass"))

const isTaggedBase = (name: string): boolean => name === "TaggedError" || name === "TaggedErrorClass"

export const requireErrorClassSuffix = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require error class names to end in Error and their _tag to equal the class name." },
    messages: {
      suffix: "Rename `{{name}}` so that it ends in `Error`.",
      tag: 'Make the tag exactly the class name: `"{{name}}"` instead of `"{{tag}}"`.'
    },
    schema: []
  },
  create: (context) => {
    const check = (node: ESTree.Class): void => {
      if (node.id === null || node.superClass === null) {
        return
      }
      const base = errorBase(node.superClass)
      if (base === null || !isErrorBase(base.name)) {
        return
      }
      const { name } = node.id
      if (!pipe(name, String.endsWith("Error"))) {
        context.report({ node: node.id, messageId: "suffix", data: { name } })
        return
      }
      if (isTaggedBase(base.name) && base.tag !== null && base.tag !== name) {
        context.report({ node: node.id, messageId: "tag", data: { name, tag: base.tag } })
      }
    }
    return { ClassDeclaration: check, ClassExpression: check }
  }
})
