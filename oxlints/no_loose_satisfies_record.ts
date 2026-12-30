import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const referenceName = (type: ESTree.TSType): string | null =>
  type.type === "TSTypeReference" && type.typeName.type === "Identifier" ? type.typeName.name : null

const recordValue = (type: ESTree.TSType): ESTree.TSType | null => {
  if (type.type !== "TSTypeReference") {
    return null
  }
  const [first, second] = type.typeArguments?.params ?? []
  if (referenceName(type) === "Readonly" && first !== undefined) {
    return recordValue(first)
  }
  return referenceName(type) === "Record" && second !== undefined ? second : null
}

const isLoose = (type: ESTree.TSType): boolean =>
  type.type === "TSUnknownKeyword" ||
  type.type === "TSAnyKeyword" ||
  type.type === "TSObjectKeyword" ||
  (type.type === "TSTypeLiteral" && Array.isReadonlyArrayEmpty(type.members)) ||
  referenceName(type) === "Function"

export const noLooseSatisfiesRecord = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow `satisfies Record<Key, Value>` whose Value is loose enough that any entry would pass."
    },
    messages: {
      precise:
        "Give the type every entry must have, such as a function signature with its parameter and return types, instead of `{{value}}`."
    },
    schema: []
  },
  create: (context) => ({
    TSSatisfiesExpression: (node: ESTree.TSSatisfiesExpression) => {
      const value = recordValue(node.typeAnnotation)
      if (value !== null && isLoose(value)) {
        context.report({ node: value, messageId: "precise", data: { value: context.sourceCode.getText(value) } })
      }
    }
  })
})
