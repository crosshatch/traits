import * as S from "effect/Schema"
import * as SchemaTransformation from "effect/SchemaTransformation"

export const StringFromU8a = S.Uint8Array.pipe(
  S.decodeTo(
    S.String,
    SchemaTransformation.transform({
      decode: (v) => new TextDecoder().decode(v),
      encode: (v) => new TextEncoder().encode(v)
    })
  )
)
