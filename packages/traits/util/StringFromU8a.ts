import { SchemaTransformation, Schema as S } from "effect"

export const StringFromU8a = S.Uint8Array.pipe(
  S.decodeTo(
    S.String,
    SchemaTransformation.transform<string, Uint8Array>({
      decode: (v) => new TextDecoder().decode(v),
      encode: (v) => new TextEncoder().encode(v)
    })
  )
)
