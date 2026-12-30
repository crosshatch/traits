import * as Array from "effect/Array"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, unwrapExpression } from "./shared/effect_modules.ts"

const unqualified: ReadonlySet<string> = new Set(["Answer", "Outcome", "Result", "Status"])

const rootName = (expression: ESTree.Expression): string | null => {
  let current = unwrapExpression(expression)
  while (current.type === "CallExpression" || current.type === "MemberExpression") {
    current = unwrapExpression(current.type === "CallExpression" ? current.callee : current.object)
  }
  return current.type === "Identifier" ? current.name : null
}

const isOwnDecodedType = (statement: ESTree.Node, name: string): boolean => {
  const declaration =
    statement.type === "ExportNamedDeclaration" && statement.declaration !== null ? statement.declaration : statement
  if (declaration.type !== "TSTypeAliasDeclaration" || declaration.id.name !== name) {
    return false
  }
  const { typeAnnotation } = declaration
  return (
    typeAnnotation.type === "TSTypeQuery" &&
    typeAnnotation.exprName.type === "TSQualifiedName" &&
    typeAnnotation.exprName.left.type === "Identifier" &&
    typeAnnotation.exprName.left.name === name &&
    typeAnnotation.exprName.right.name === "Type"
  )
}

export const noUnqualifiedSchemaName = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow exported schemas named only Answer, Outcome, Result or Status." },
    messages: {
      qualify:
        "Rename `{{name}}` to include its domain, as in `TraitAdoption{{name}}`. Moving it to another module does not fix the name."
    },
    schema: []
  },
  create: (context) => {
    const program = context.sourceCode.ast
    const schemaNames = collectEffectModuleNames(program).get("Schema") ?? new Set<string>()
    const isSchema = (name: string, definition: ESTree.Expression | null): boolean => {
      const root = definition === null ? null : rootName(definition)
      return (
        (root !== null && schemaNames.has(root)) ||
        Array.some(program.body, (statement) => isOwnDecodedType(statement, name))
      )
    }
    const check = (id: ESTree.Node | null, definition: ESTree.Expression | null): void => {
      if (id?.type === "Identifier" && unqualified.has(id.name) && isSchema(id.name, definition)) {
        context.report({ node: id, messageId: "qualify", data: { name: id.name } })
      }
    }
    return {
      ExportNamedDeclaration: (node: ESTree.ExportNamedDeclaration) => {
        const { declaration } = node
        if (declaration?.type === "VariableDeclaration") {
          for (const declarator of declaration.declarations) {
            check(declarator.id, declarator.init)
          }
        }
        if (declaration?.type === "ClassDeclaration") {
          check(declaration.id, declaration.superClass)
        }
      }
    }
  }
})
