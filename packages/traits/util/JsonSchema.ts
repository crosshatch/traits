import { JsonSchema, Schema as S } from "effect"

/** The titled draft-07 JSON Schema of a schema's encoded form, as JSON text with its definitions inline. */
export const make = (schema: S.Top, title: string) => {
  const { schema: root, definitions } = schema.pipe(S.toJsonSchemaDocument, JsonSchema.toDocumentDraft07)
  return JSON.stringify({ $schema: JsonSchema.META_SCHEMA_URI_DRAFT_07, title, ...root, definitions }, undefined, 2)
}
