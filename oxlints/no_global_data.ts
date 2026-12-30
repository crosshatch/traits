import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { defineRule, type ESTree, type Variable } from "vite-plus/lint/plugins"

import { outermostWrapper, unwrapWrappers } from "./shared/expression_wrappers.ts"

const mutatingMethods: ReadonlySet<string> = new Set([
  "add",
  "clear",
  "copyWithin",
  "delete",
  "fill",
  "pop",
  "push",
  "reverse",
  "set",
  "shift",
  "sort",
  "splice",
  "unshift"
])

const containerConstructors: ReadonlySet<string> = new Set(["Array", "Map", "Object", "Set", "WeakMap", "WeakSet"])

function isMutableContainer(init: ESTree.Expression): boolean {
  const value = unwrapWrappers(init)
  return (
    value.type === "ObjectExpression" ||
    value.type === "ArrayExpression" ||
    (value.type === "NewExpression" &&
      value.callee.type === "Identifier" &&
      containerConstructors.has(value.callee.name))
  )
}

const isMemberNamed = (node: ESTree.MemberExpression, name: (name: string) => boolean): boolean =>
  !node.computed && node.property.type === "Identifier" && name(node.property.name)

function isObjectAssignTarget(node: ESTree.Node): boolean {
  const parent = node.parent
  return (
    parent?.type === "CallExpression" &&
    parent.arguments[0] === node &&
    parent.callee.type === "MemberExpression" &&
    parent.callee.object.type === "Identifier" &&
    parent.callee.object.name === "Object" &&
    isMemberNamed(parent.callee, (name) => name === "assign")
  )
}

function mutatesThroughReference(identifier: ESTree.Node): boolean {
  let current = outermostWrapper(identifier)
  if (isObjectAssignTarget(current)) {
    return true
  }
  while (current.parent?.type === "MemberExpression" && current.parent.object === current) {
    const member = current.parent
    const outer = outermostWrapper(member)
    const parent = outer.parent
    if (
      (parent?.type === "AssignmentExpression" && parent.left === outer) ||
      parent?.type === "UpdateExpression" ||
      (parent?.type === "UnaryExpression" && parent.operator === "delete") ||
      (parent?.type === "CallExpression" &&
        parent.callee === outer &&
        isMemberNamed(member, (name) => mutatingMethods.has(name)))
    ) {
      return true
    }
    current = outer
  }
  return false
}

const isMutatedInFile = (variable: Variable): boolean =>
  Array.some(variable.references, (reference) => !reference.init && mutatesThroughReference(reference.identifier))

function exportedNames(program: ESTree.Program): ReadonlySet<string> {
  const names = new Set<string>()
  for (const statement of program.body) {
    if (statement.type === "ExportNamedDeclaration") {
      if (statement.declaration?.type === "VariableDeclaration") {
        for (const declarator of statement.declaration.declarations) {
          if (declarator.id.type === "Identifier") {
            names.add(declarator.id.name)
          }
        }
      }
      if (statement.source === null) {
        for (const specifier of statement.specifiers) {
          if (specifier.local.type === "Identifier") {
            names.add(specifier.local.name)
          }
        }
      }
    }
    if (statement.type === "ExportDefaultDeclaration" && statement.declaration.type === "Identifier") {
      names.add(statement.declaration.name)
    }
  }
  return names
}

function moduleDeclarators(program: ESTree.Program): readonly ESTree.VariableDeclarator[] {
  return Array.flatMap(program.body, (statement) => {
    const declaration =
      statement.type === "ExportNamedDeclaration" ? Option.fromNullishOr(statement.declaration) : Option.some(statement)
    return Option.match(declaration, {
      onNone: () => [],
      onSome: (node) => (node.type === "VariableDeclaration" ? node.declarations : [])
    })
  })
}

/** Flag exported module-level containers that the module mutates. */
export const noGlobalData = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow exported objects, arrays, Maps and Sets that the module mutates, which makes them shared global state."
    },
    messages: {
      globalData:
        "`{{name}}` is exported module state that this file mutates. Keep it private behind functions, or hold it in a service's `Ref`."
    }
  },
  createOnce(context) {
    return {
      Program(program) {
        const exported = exportedNames(program)
        for (const declarator of moduleDeclarators(program)) {
          if (
            declarator.id.type !== "Identifier" ||
            !exported.has(declarator.id.name) ||
            declarator.init === null ||
            !isMutableContainer(declarator.init)
          ) {
            continue
          }
          const variable = context.sourceCode.getDeclaredVariables(declarator)[0]
          if (variable !== undefined && isMutatedInFile(variable)) {
            context.report({ node: declarator.id, messageId: "globalData", data: { name: declarator.id.name } })
          }
        }
      }
    }
  }
})
