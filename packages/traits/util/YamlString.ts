import { Effect, Schema as S, SchemaGetter, SchemaIssue } from "effect"
import { Yaml } from "effect/encoding"

import { sortKeysDeep } from "./sortKeys.ts"

const fromYamlString = <T extends S.Constraint>(schema: T) =>
  S.String.pipe(
    S.decodeTo(S.Unknown, {
      decode: SchemaGetter.transformEffect((input, options) =>
        Effect.fromResult(Yaml.parse(input)).pipe(
          Effect.mapError((error) => new SchemaIssue.InvalidValue({ message: error.message }, input, options))
        )
      ),
      encode: SchemaGetter.transformEffect((input, options) =>
        Effect.fromResult(Yaml.stringify(sortKeysDeep(input))).pipe(
          Effect.mapError((error) => new SchemaIssue.InvalidValue({ message: error.message }, input, options))
        )
      )
    }),
    S.decodeTo(S.toCodecJson(schema))
  )

const encoders = new WeakMap<S.Constraint, (value: unknown) => Effect.Effect<string, S.SchemaError>>()
export const encode = <T extends S.Constraint & { readonly EncodingServices: never }>(
  schema: T
): ((value: T["Type"]) => Effect.Effect<string, S.SchemaError>) =>
  encoders.getOrInsertComputed(schema, () =>
    Effect.fn("YamlString.encode")(S.encodeEffect(fromYamlString(schema), { onExcessProperty: "error" }))
  )

const decoders = new WeakMap<S.Constraint, (content: string) => Effect.Effect<unknown, S.SchemaError>>()
export const decode = <T extends S.Constraint & { readonly DecodingServices: never }>(
  schema: T
): ((content: string) => Effect.Effect<T["Type"], S.SchemaError>) =>
  decoders.getOrInsertComputed(schema, () =>
    Effect.fn("YamlString.decode")(S.decodeEffect(fromYamlString(schema), { onExcessProperty: "error" }))
  )
