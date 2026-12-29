import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const CAPITALIZED = /^[A-Z]/u

const schemaName = (name: ESTree.TSTypeQuery["exprName"]): ESTree.Node | null => {
  if (name.type !== "TSQualifiedName" || name.right.name !== "Type") {
    return null
  }
  return name.left.type === "TSQualifiedName" ? name.left.right : name.left
}

const isOwnAlias = (node: ESTree.TSTypeQuery, schema: ESTree.Node): boolean =>
  node.parent.type === "TSTypeAliasDeclaration" &&
  node.exprName.type === "TSQualifiedName" &&
  node.exprName.left === schema &&
  schema.type === "Identifier" &&
  node.parent.id.name === schema.name

export const noInlineSchemaType = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require a schema's decoded type to be referenced through a same-named type alias, not `typeof X.Type`."
    },
    messages: {
      alias:
        "Declare `type {{name}} = typeof {{name}}.Type` beside the schema and reference `{{name}}` instead of writing `typeof {{name}}.Type` inline."
    },
    schema: []
  },
  create: (context) => ({
    TSTypeQuery: (node: ESTree.TSTypeQuery) => {
      const schema = schemaName(node.exprName)
      if (schema === null || schema.type !== "Identifier" || !CAPITALIZED.test(schema.name)) {
        return
      }
      if (!isOwnAlias(node, schema)) {
        context.report({ node, messageId: "alias", data: { name: schema.name } })
      }
    }
  })
})
