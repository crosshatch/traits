import { pipe, String } from "effect"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { unwrapExpression } from "./shared/effect_modules.ts"

const isErrorBase = (name: string): boolean =>
  pipe(name, String.endsWith("Error")) || pipe(name, String.endsWith("ErrorClass"))

const isNameKey = (key: ESTree.Node, computed: boolean): boolean =>
  !computed && ((key.type === "Identifier" && key.name === "name") || (key.type === "Literal" && key.value === "name"))

const baseName = (expression: ESTree.Expression): string | null => {
  if (expression.type === "Identifier") {
    return expression.name
  }
  if (expression.type === "MemberExpression" && !expression.computed && expression.property.type === "Identifier") {
    return expression.property.name
  }
  return null
}

export const noErrorNameField = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow a `name` payload field on error classes, where it shadows Error.name." },
    messages: {
      name: "Rename this field after what it identifies, such as `traitName`. A `name` field shadows Error.name, which holds the error type."
    },
    schema: []
  },
  create: (context) => {
    const check = (node: ESTree.Class): void => {
      if (node.superClass === null) {
        return
      }
      const fields: Array<ESTree.Node> = []
      let current = unwrapExpression(node.superClass)
      while (current.type === "CallExpression") {
        for (const argument of current.arguments) {
          if (argument.type !== "ObjectExpression") {
            continue
          }
          for (const property of argument.properties) {
            if (property.type === "Property" && isNameKey(property.key, property.computed)) {
              fields.push(property.key)
            }
          }
        }
        current = unwrapExpression(current.callee)
      }
      const base = baseName(current)
      if (base === null || !isErrorBase(base)) {
        return
      }
      for (const parameter of node.superTypeArguments?.params ?? []) {
        if (parameter.type !== "TSTypeLiteral") {
          continue
        }
        for (const member of parameter.members) {
          if (member.type === "TSPropertySignature" && isNameKey(member.key, member.computed)) {
            fields.push(member.key)
          }
        }
      }
      for (const field of fields) {
        context.report({ node: field, messageId: "name" })
      }
    }
    return { ClassDeclaration: check, ClassExpression: check }
  }
})
