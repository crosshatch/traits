import { Order, Predicate, Record, Schema as S, type SchemaGetter, SchemaTransformation, Array } from "effect"

import { TraitAssertion } from "./TraitAssertion.ts"
import { TraitBody } from "./TraitBody.ts"
import { TraitMatch } from "./TraitMatch.ts"
import { TraitName } from "./TraitName.ts"
import { TraitPrelude } from "./TraitPrelude.ts"
import { TraitPurpose } from "./TraitPurpose.ts"
import { TraitSubject } from "./TraitSubject.ts"

export type Trait = typeof Trait.Type
export const Trait = S.Struct({
  name: TraitName,
  subject: TraitSubject.pipe(S.optionalKey),
  match: TraitMatch.pipe(S.optionalKey),
  assertion: TraitAssertion.pipe(S.optionalKey),
  purpose: TraitPurpose,
  prelude: TraitPrelude.pipe(S.optionalKey),
  body: TraitBody.pipe(S.optionalKey)
})

const orderByKey = Order.mapInput(Order.String, ([key]: readonly [string, unknown]) => key)

const replacer: SchemaGetter.JsonReplacer = (_, value: unknown) =>
  Predicate.isObject(value) ? Record.fromEntries(Array.sort(Record.toEntries(value), orderByKey)) : value

export const TraitJson = S.toCodecJson(Trait)
export const encodeJson = S.encodeEffect(TraitJson)

export const TraitJsonString = S.fromJsonString(TraitJson, { replacer })
export const encodeJsonString = S.encodeEffect(TraitJsonString)

export const TraitJsonStringBytes = S.Uint8Array.pipe(
  S.decodeTo(
    TraitJsonString,
    SchemaTransformation.transform<string, Uint8Array>({
      encode: (v) => new TextEncoder().encode(v),
      decode: (v) => new TextDecoder().decode(v)
    })
  )
)
export const encodeBytes = S.encodeEffect(TraitJsonStringBytes)
