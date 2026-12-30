import * as Predicate from "effect/Predicate"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { declaredTable, exported, tableFactories } from "./shared/drizzle_tables.ts"

const INFERRED_MODEL = /^\$infer(?:Select|Insert)$/u
const INFER_HELPER = /^Infer(?:Select|Insert)Model$/u

const isTableType = (statement: ESTree.Node | undefined, name: string) => {
  const declaration = exported(statement)
  return (
    declaration?.type === "TSTypeAliasDeclaration" &&
    declaration.id.name === name &&
    declaration.typeAnnotation.type === "TSTypeQuery" &&
    declaration.typeAnnotation.exprName.type === "Identifier" &&
    declaration.typeAnnotation.exprName.name === name
  )
}

const isInferredModel = (type: ESTree.TSType) => {
  if (type.type === "TSIndexedAccessType") {
    const { indexType } = type
    return (
      indexType.type === "TSLiteralType" &&
      indexType.literal.type === "Literal" &&
      Predicate.isString(indexType.literal.value) &&
      INFERRED_MODEL.test(indexType.literal.value)
    )
  }
  if (type.type === "TSTypeQuery") {
    return type.exprName.type === "TSQualifiedName" && INFERRED_MODEL.test(type.exprName.right.name)
  }
  return type.type === "TSTypeReference" && type.typeName.type === "Identifier" && INFER_HELPER.test(type.typeName.name)
}

/** Require each exported Drizzle table to carry a same-named type, and ban separate aliases of its row types. */
export const requireSameNamedTableType = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require `export type table = typeof table` directly above each exported Drizzle table, and disallow exported aliases of a table's inferred row types."
    },
    messages: {
      alias: "Declare `export type {{name}} = typeof {{name}}` directly above this table.",
      model:
        "Read a table's row types through its same-named type, such as `{{example}}`, instead of exporting an alias for them."
    }
  },
  create(context) {
    const program = context.sourceCode.ast
    const factories = tableFactories(program)
    return {
      Program() {
        for (const [index, statement] of program.body.entries()) {
          const name = exported(statement) === null ? null : declaredTable(statement, factories)
          if (name !== null && !isTableType(program.body[index - 1], name.name)) {
            context.report({ node: name, messageId: "alias", data: { name: name.name } })
          }
          const declaration = exported(statement)
          if (declaration?.type === "TSTypeAliasDeclaration" && isInferredModel(declaration.typeAnnotation)) {
            context.report({ node: declaration.id, messageId: "model", data: { example: 'users["$inferSelect"]' } })
          }
        }
      }
    }
  }
})
