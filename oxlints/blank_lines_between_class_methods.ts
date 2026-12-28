import { Array, pipe, String } from "effect"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const isImplementation = (member: ESTree.ClassElement): member is ESTree.MethodDefinition =>
  member.type === "MethodDefinition" && member.value.body !== null

const blankLine = /\n[^\S\n]*\n/u

/** Require a blank line between adjacent method, accessor and constructor implementations in a class. */
export const blankLinesBetweenClassMethods = defineRule({
  meta: {
    type: "layout",
    docs: {
      description: "Require a blank line between adjacent class method implementations."
    },
    fixable: "whitespace",
    messages: {
      missingBlankLine: "Separate this method from the one before it with a blank line."
    },
    schema: []
  },
  create: (context) => ({
    ClassBody(node) {
      const source = context.sourceCode.getText()
      for (const [previous, current] of Array.zip(node.body, Array.drop(node.body, 1))) {
        if (!isImplementation(previous) || !isImplementation(current)) {
          continue
        }
        const between = pipe(source, String.slice(previous.range[1], current.range[0]))
        if (blankLine.test(between)) {
          continue
        }
        context.report({
          node: current,
          messageId: "missingBlankLine",
          fix: (fixer) => fixer.insertTextAfterRange(previous.range, "\n")
        })
      }
    }
  })
})
