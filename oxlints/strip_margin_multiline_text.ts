import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Match from "effect/Match"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const isStripMarginCall = (node: ESTree.Node): node is ESTree.CallExpression =>
  node.type === "CallExpression" &&
  node.callee.type === "MemberExpression" &&
  !node.callee.computed &&
  node.callee.object.type === "Identifier" &&
  node.callee.object.name === "String" &&
  node.callee.property.type === "Identifier" &&
  node.callee.property.name === "stripMargin"

const isBlank = (line: string) => String.isEmpty(String.trim(line))

export const stripMarginMultilineText = defineRule({
  meta: {
    type: "layout",
    docs: {
      description:
        "Require multiline template literals to use Effect String.stripMargin, as the whole value of a variable, property or return, with every | and the closing backtick aligned with that variable, property or return."
    },
    fixable: "whitespace",
    messages: {
      missing: "Write multiline text with String.stripMargin and a leading | on each line.",
      extract:
        "Make this String.stripMargin call the whole value of a variable, property or return, extracting a named constant if needed.",
      marker: "Start each line of String.stripMargin text with |.",
      align:
        "Align every | and the closing backtick with the variable, property or return this String.stripMargin call is the value of."
    },
    schema: []
  },
  create: (context) => ({
    TemplateLiteral: (node) => {
      const parent = node.parent
      if (
        parent.type === "TaggedTemplateExpression" ||
        (isStripMarginCall(parent) && parent.arguments[0] === node) ||
        !Array.some(node.quasis, (quasi) => pipe(quasi.value.raw, String.includes("\n")))
      ) {
        return
      }
      context.report({ node, messageId: "missing" })
    },
    CallExpression: (node) => {
      const [template] = node.arguments
      if (!isStripMarginCall(node) || template?.type !== "TemplateLiteral") {
        return
      }
      const anchor = Match.value(node.parent).pipe(
        Match.discriminator("type")("VariableDeclarator", (p) => (p.init === node ? p.parent : undefined)),
        Match.discriminator("type")("Property", "PropertyDefinition", (p) => (p.value === node ? p : undefined)),
        Match.discriminator("type")("ReturnStatement", (p) => p),
        Match.discriminator("type")("ArrowFunctionExpression", (p) => (p.body === node ? node : undefined)),
        Match.orElse(() => undefined)
      )
      if (anchor === undefined) {
        context.report({ node, messageId: "extract" })
        return
      }
      const source = context.sourceCode.getText()
      const anchorLine = pipe(source, String.slice(0, anchor.range[0]), String.split("\n"), Array.lastNonEmpty)
      const indent = /^[ \t]*/u.exec(anchorLine)?.[0] ?? ""
      const start = template.range[0] + 1
      const end = template.range[1] - 1
      const lines = pipe(source, String.slice(start, end), String.split("\n"))
      if (lines.length === 1) {
        return
      }
      let offset = start
      const checked = Array.map(lines, (line, index) => {
        const lineStart = offset
        offset += line.length + 1
        const inExpression = Array.some(
          template.expressions,
          (expression) => expression.range[0] < lineStart && lineStart <= expression.range[1]
        )
        const isLast = index === lines.length - 1
        if (index === 0 || inExpression || (!isLast && isBlank(line))) {
          return { line, expected: line, hasMarker: true }
        }
        if (isLast) {
          return { line, expected: isBlank(line) ? indent : line, hasMarker: true }
        }
        const text = String.trimStart(line)
        const hasMarker = pipe(text, String.startsWith("|"))
        return { line, expected: hasMarker ? `${indent}${text}` : line, hasMarker }
      })
      if (!Array.every(checked, (entry) => entry.hasMarker)) {
        context.report({ node: template, messageId: "marker" })
        return
      }
      if (Array.some(checked, (entry) => entry.line !== entry.expected)) {
        context.report({
          node: template,
          messageId: "align",
          fix: (fixer) =>
            fixer.replaceTextRange(
              [start, end],
              pipe(
                checked,
                Array.map((entry) => entry.expected),
                Array.join("\n")
              )
            )
        })
      }
    }
  })
})
