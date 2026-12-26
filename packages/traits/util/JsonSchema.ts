import { Effect, JsonSchema, Schema as S } from "effect"

const encode = S.encodeUnknownEffect(S.fromJsonString(S.JsonObject, { space: 2 }))

/** The titled draft-07 JSON Schema of a schema's encoded form, as JSON text with its definitions inline. */
export const make = Effect.fn("JsonSchema.make")(function* (schema: S.Top, title: string) {
  const { schema: root, definitions } = schema.pipe(S.toJsonSchemaDocument, JsonSchema.toDocumentDraft07)
  return yield* encode({ $schema: JsonSchema.META_SCHEMA_URI_DRAFT_07, title, ...root, definitions })
})
