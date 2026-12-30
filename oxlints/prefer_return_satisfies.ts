import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const annotatedLiteral = (statement: ESTree.Node): ESTree.VariableDeclarator | null => {
  if (statement.type !== "VariableDeclaration" || statement.kind !== "const") {
    return null
  }
  const [declarator, ...others] = statement.declarations
  if (declarator === undefined || Array.isReadonlyArrayNonEmpty(others)) {
    return null
  }
  const { id, init } = declarator
  const isLiteral = init?.type === "ObjectExpression" || init?.type === "ArrayExpression"
  return id.type === "Identifier" && id.typeAnnotation !== null && id.typeAnnotation !== undefined && isLiteral
    ? declarator
    : null
}

export const preferReturnSatisfies = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Require a typed literal that is only returned to be returned directly with a satisfies constraint."
    },
    messages: {
      satisfies:
        "Return the literal directly and constrain it with `satisfies {{type}}` instead of binding it to `{{name}}`."
    },
    schema: []
  },
  create: (context) => ({
    ReturnStatement: (node: ESTree.ReturnStatement) => {
      const { argument, parent } = node
      if (argument?.type !== "Identifier" || parent.type !== "BlockStatement") {
        return
      }
      const previous = parent.body[parent.body.indexOf(node) - 1]
      const declarator = previous === undefined ? null : annotatedLiteral(previous)
      if (declarator === null || declarator.id.type !== "Identifier" || declarator.id.name !== argument.name) {
        return
      }
      const [variable] = context.sourceCode.getDeclaredVariables(declarator)
      const reads = Array.filter(variable?.references ?? [], (reference) => reference.isRead())
      const annotation = declarator.id.typeAnnotation?.typeAnnotation
      if (reads.length === 1 && annotation !== undefined) {
        context.report({
          node: declarator,
          messageId: "satisfies",
          data: { name: argument.name, type: context.sourceCode.getText(annotation) }
        })
      }
    }
  })
})
