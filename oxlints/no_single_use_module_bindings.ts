import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const bareTypes: ReadonlySet<string> = new Set([
  "ArrayExpression",
  "CallExpression",
  "Identifier",
  "Literal",
  "MemberExpression",
  "NewExpression",
  "ObjectExpression",
  "TaggedTemplateExpression",
  "TemplateLiteral"
])

const definesFunction = (text: string) => /[=]>|\bfunction\b|\bclass\b/u.test(text)

const functionTypes: ReadonlySet<string> = new Set([
  "ArrowFunctionExpression",
  "FunctionDeclaration",
  "FunctionExpression"
])

const isInsideFunction = (node: ESTree.Node) => {
  let current = node.parent
  while (current !== null && current !== undefined) {
    if (functionTypes.has(current.type)) {
      return true
    }
    current = current.parent
  }
  return false
}

/**
 * Disallow unexported module-level constants that are referenced once and only add a name. A constant used once at
 * module level is reported whatever its value. A constant used once inside a function is reported when its value is a
 * call, which the user of the result can make itself, and is left for a person to inline because the call would then run
 * on every use. Literals, collections and instances used inside a function are named constants or values built once,
 * and stay.
 */
export const noSingleUseModuleBindings = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow unexported module-level constants referenced exactly once, at module level or as the result of a call."
    },
    fixable: "code",
    messages: {
      singleUse: "`{{name}}` is used once. Write its value at that use instead of binding it at module level."
    },
    schema: []
  },
  create: (context) => ({
    Program(program) {
      const { sourceCode } = context
      for (const statement of program.body) {
        if (statement.type !== "VariableDeclaration" || statement.kind !== "const" || statement.declare === true) {
          continue
        }
        for (const declarator of statement.declarations) {
          const { id, init } = declarator
          if (id.type !== "Identifier" || init === null) {
            continue
          }
          const value = sourceCode.getText(init)
          if (definesFunction(value)) {
            continue
          }
          const variable = sourceCode.getDeclaredVariables(declarator)[0]
          if (variable === undefined) {
            continue
          }
          const uses = Array.filter(variable.references, (reference) => !reference.init)
          const [use] = uses
          if (uses.length !== 1 || use === undefined || !use.isRead()) {
            continue
          }
          const identifier = use.identifier as ESTree.Node
          const parent = identifier.parent
          if (
            parent?.type === "ExportSpecifier" ||
            parent?.type === "TSTypeQuery" ||
            parent?.type === "TSQualifiedName"
          ) {
            continue
          }
          const perCall = isInsideFunction(identifier)
          if (init.type !== "CallExpression" && perCall) {
            continue
          }
          const shorthand = parent?.type === "Property" && parent.shorthand
          const fixable =
            !perCall &&
            statement.declarations.length === 1 &&
            (id.typeAnnotation === null || id.typeAnnotation === undefined) &&
            Array.isReadonlyArrayEmpty(sourceCode.getCommentsBefore(statement))
          context.report({
            node: id,
            messageId: "singleUse",
            data: { name: id.name },
            ...(fixable && {
              fix: (fixer) => {
                const expression = bareTypes.has(init.type) ? value : `(${value})`
                const text = sourceCode.getText()
                const end = text[statement.range[1]] === "\n" ? statement.range[1] + 1 : statement.range[1]
                return [
                  fixer.replaceTextRange(identifier.range, shorthand ? `${id.name}: ${expression}` : expression),
                  fixer.removeRange([statement.range[0], end])
                ]
              }
            })
          })
        }
      }
    }
  })
})
