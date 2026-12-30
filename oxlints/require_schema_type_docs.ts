import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule } from "vite-plus/lint/plugins"

/** Require a doc comment on each exported type alias inferred from a schema, so the modeled value is described on hover. */
export const requireSchemaTypeDocs = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require a doc comment directly above each exported type alias inferred from a schema, such as `export type Name = typeof Name.Type`."
    },
    messages: {
      document: "Give `{{name}}` a `/** ... */` doc comment directly above it that describes the value it models."
    },
    schema: []
  },
  create: (context) => ({
    ExportNamedDeclaration(node) {
      const { declaration } = node
      if (declaration?.type !== "TSTypeAliasDeclaration") {
        return
      }
      const { typeAnnotation } = declaration
      if (
        typeAnnotation.type !== "TSTypeQuery" ||
        typeAnnotation.exprName.type !== "TSQualifiedName" ||
        typeAnnotation.exprName.right.name !== "Type"
      ) {
        return
      }
      const comment = context.sourceCode.getCommentsBefore(node).at(-1)
      if (comment === undefined || comment.type !== "Block" || !pipe(comment.value, String.startsWith("*"))) {
        context.report({ node: declaration.id, messageId: "document", data: { name: declaration.id.name } })
      }
    }
  })
})
