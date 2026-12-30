import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { contains, isFunction } from "./shared/effect_modules.ts"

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

const suspendingTypes: ReadonlySet<string> = new Set(["AwaitExpression", "YieldExpression"])

const effectfulTypes: ReadonlySet<string> = new Set([
  "AssignmentExpression",
  "AwaitExpression",
  "CallExpression",
  "NewExpression",
  "TaggedTemplateExpression",
  "UpdateExpression",
  "YieldExpression"
])

const definitionTypes: ReadonlySet<string> = new Set([
  "ArrowFunctionExpression",
  "ClassExpression",
  "FunctionExpression"
])

const deferringTypes: ReadonlySet<string> = new Set([
  "AssignmentPattern",
  "ChainExpression",
  "ClassDeclaration",
  "ClassExpression",
  "DoWhileStatement",
  "ForInStatement",
  "ForOfStatement",
  "ForStatement",
  "SwitchCase",
  "TryStatement",
  "WhileStatement"
])

const slotTypes: ReadonlySet<string> = new Set([
  "ArrayExpression",
  "CallExpression",
  "ExpressionStatement",
  "NewExpression",
  "Property",
  "ReturnStatement",
  "SpreadElement",
  "VariableDeclarator"
])

const typeOnlyParents: ReadonlySet<string> = new Set(["TSQualifiedName", "TSTypeQuery"])

const alwaysEvaluated = (parent: ESTree.Node, child: ESTree.Node) => {
  if (isFunction(parent) || deferringTypes.has(parent.type)) {
    return false
  }
  if (parent.type === "IfStatement" || parent.type === "ConditionalExpression") {
    return parent.test === child
  }
  if (parent.type === "LogicalExpression") {
    return parent.left === child
  }
  return true
}

const evaluatedOnceIn = (statement: ESTree.Node, use: ESTree.Node) => {
  let child = use
  while (child !== statement) {
    const parent = child.parent
    if (parent === null || parent === undefined || !alwaysEvaluated(parent, child)) {
      return false
    }
    child = parent
  }
  return true
}

/**
 * Disallow local constants that name a value passed whole, once, in the statement that follows: as a sole argument, an
 * element, a property, an initializer or a result. The value is written there instead. Awaited and yielded values,
 * functions and classes, annotated bindings, destructuring, multiline templates and bindings with a comment stay bound,
 * and so does a value used as part of a larger expression or as one argument among several, where the name still
 * explains it. A constant is left alone
 * unless moving its value keeps evaluation the same: the use must run exactly once whenever the statement runs, and
 * nothing with an effect may run in that statement before it.
 */
export const noSingleUseLocalBindings = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow local constants whose value is passed whole exactly once, in the statement that follows."
    },
    fixable: "code",
    messages: {
      singleUse: "`{{name}}` is used once, in the next statement. Write its value there instead of binding it."
    },
    schema: []
  },
  create: (context) => ({
    VariableDeclaration(statement) {
      const block = statement.parent
      const [declarator] = statement.declarations
      if (
        block?.type !== "BlockStatement" ||
        statement.kind !== "const" ||
        statement.declarations.length !== 1 ||
        declarator === undefined
      ) {
        return
      }
      const { id, init } = declarator
      if (
        id.type !== "Identifier" ||
        (id.typeAnnotation !== null && id.typeAnnotation !== undefined) ||
        init === null ||
        definitionTypes.has(init.type) ||
        contains(init, (node) => suspendingTypes.has(node.type))
      ) {
        return
      }
      const { sourceCode } = context
      const next = block.body[block.body.indexOf(statement) + 1]
      const variable = sourceCode.getDeclaredVariables(declarator)[0]
      if (
        next === undefined ||
        variable === undefined ||
        Array.isReadonlyArrayNonEmpty(sourceCode.getCommentsBefore(statement)) ||
        Array.isReadonlyArrayNonEmpty(sourceCode.getCommentsBefore(next))
      ) {
        return
      }
      const value = sourceCode.getText(init)
      if (contains(init, (node) => node.type === "TemplateLiteral" && node.loc.start.line !== node.loc.end.line)) {
        return
      }
      const uses = Array.filter(variable.references, (reference) => !reference.init)
      const [use] = uses
      if (uses.length !== 1 || use === undefined || !use.isRead()) {
        return
      }
      const identifier = use.identifier as ESTree.Node
      const parent = identifier.parent
      if (
        parent === null ||
        parent === undefined ||
        typeOnlyParents.has(parent.type) ||
        !slotTypes.has(parent.type) ||
        ((parent.type === "CallExpression" || parent.type === "NewExpression") && parent.arguments.length !== 1) ||
        (parent.type === "CallExpression" && parent.callee === identifier) ||
        identifier.range[0] < next.range[0] ||
        identifier.range[1] > next.range[1] ||
        !evaluatedOnceIn(next, identifier) ||
        contains(next, (node) => effectfulTypes.has(node.type) && node.range[1] <= identifier.range[0])
      ) {
        return
      }
      const expression = bareTypes.has(init.type) ? value : `(${value})`
      context.report({
        node: id,
        messageId: "singleUse",
        data: { name: id.name },
        fix: (fixer) => [
          fixer.replaceTextRange(
            identifier.range,
            parent.type === "Property" && parent.shorthand ? `${id.name}: ${expression}` : expression
          ),
          fixer.removeRange([statement.range[0], next.range[0]])
        ]
      })
    }
  })
})
