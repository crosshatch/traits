import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const isPipeCall = (node: ESTree.Node): node is ESTree.CallExpression =>
  node.type === "CallExpression" &&
  ((node.callee.type === "Identifier" && node.callee.name === "pipe") ||
    (node.callee.type === "MemberExpression" &&
      !node.callee.computed &&
      node.callee.property.type === "Identifier" &&
      node.callee.property.name === "pipe"))

/** Require a constructor that ends a pipeline to be the pipeline's last step, so the steps read in execution order. */
export const noConstructorAroundPipe = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow wrapping a pipe call in a constructor; make the construction the last step of the pipe."
    },
    fixable: "code",
    messages: {
      wrapped: "Construct inside the pipeline: make `(value) => new {{name}}(value)` its last step."
    },
    schema: []
  },
  create: (context) => ({
    NewExpression(node) {
      const [argument] = node.arguments
      if (node.arguments.length !== 1 || argument === undefined || !isPipeCall(argument)) {
        return
      }
      const text = context.sourceCode.getText()
      const construction = pipe(text, String.slice(node.range[0], argument.range[0]), String.trim)
      const last = argument.arguments.at(-1)
      context.report({
        node,
        messageId: "wrapped",
        data: { name: context.sourceCode.getText(node.callee) },
        ...(last !== undefined &&
          !/\bvalue\b/u.test(construction) && {
            fix: (fixer) =>
              fixer.replaceTextRange(
                node.range,
                `${pipe(text, String.slice(argument.range[0], last.range[1]))}, (value) => ${construction}value)${pipe(text, String.slice(last.range[1], argument.range[1]))}`
              )
          })
      })
    }
  })
})
