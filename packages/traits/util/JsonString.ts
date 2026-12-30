import * as Effect from "effect/Effect"
import * as S from "effect/Schema"
import type * as SchemaGetter from "effect/SchemaGetter"

import { sortKeys } from "./sortKeys.ts"

const replacer: SchemaGetter.JsonReplacer = (_, value: S.Json) => sortKeys(value)

const encoders = new WeakMap<S.Constraint, (value: S.Constraint["Type"]) => Effect.Effect<string, S.SchemaError>>()
export const encode = <T extends S.Constraint & { readonly EncodingServices: never }>(
  schema: T
): ((value: T["Type"]) => Effect.Effect<string, S.SchemaError>) =>
  encoders.getOrInsertComputed(schema, () =>
    Effect.fn("JsonString.encode")(
      S.encodeEffect(S.fromJsonString(S.toCodecJson(schema), { replacer, space: 2 }), { onExcessProperty: "error" })
    )
  )

const decoders = new WeakMap<S.Constraint, (content: string) => Effect.Effect<unknown, S.SchemaError>>()
export const decode = <T extends S.Constraint & { readonly DecodingServices: never }>(
  schema: T
): ((content: string) => Effect.Effect<T["Type"], S.SchemaError>) =>
  decoders.getOrInsertComputed(schema, () =>
    Effect.fn("JsonString.decode")(
      S.decodeEffect(S.fromJsonString(S.toCodecJson(schema)), { onExcessProperty: "error" })
    )
  )
