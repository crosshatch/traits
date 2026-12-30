import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

type Assertion = ESTree.TSAsExpression | ESTree.TSTypeAssertion

const isAssertion = (node: ESTree.Node): node is Assertion =>
  node.type === "TSAsExpression" || node.type === "TSTypeAssertion"

const unparenthesized = (node: ESTree.Expression): ESTree.Expression =>
  node.type === "ParenthesizedExpression" ? unparenthesized(node.expression) : node

const isConst = ({ typeAnnotation }: Assertion) =>
  typeAnnotation.type === "TSTypeReference" &&
  typeAnnotation.typeName.type === "Identifier" &&
  typeAnnotation.typeName.name === "const"

const assertsOuter = ({ parent }: ESTree.Node): boolean =>
  parent !== null && (parent.type === "ParenthesizedExpression" ? assertsOuter(parent) : isAssertion(parent))

const chain = (node: ESTree.Expression): ReadonlyArray<Assertion> => {
  const expression = unparenthesized(node)
  return isAssertion(expression) ? [expression, ...chain(expression.expression)] : []
}

export const noChainedTypeAssertions = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow chained type assertions, except chains made only of const assertions." },
    messages: {
      chained:
        "This assertion chain discards type evidence. Keep the original precise type, or parse untrusted input at its boundary before narrowing it."
    },
    schema: []
  },
  create: (context) => {
    const check = (node: Assertion) => {
      if (assertsOuter(node)) {
        return
      }
      const assertions = chain(node)
      if (assertions.length > 1 && !Array.every(assertions, isConst)) {
        context.report({ node, messageId: "chained" })
      }
    }
    return { TSAsExpression: check, TSTypeAssertion: check }
  }
})
