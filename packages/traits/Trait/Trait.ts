import { Order, Schema as S, Predicate, Array, Record, SchemaTransformation } from "effect"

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
  match: TraitMatch.annotateKey({
    description:
      "The files the trait can apply to, as one glob pattern or a list of them; every file when omitted. A file that none of them matches is not checked against the trait at all, which costs nothing, where the subject is judged by a model."
  }).pipe(S.optionalKey),
  assertion: TraitAssertion.annotateKey({
    description: "The assertion to assess; omitted for guidance-only traits that produce no assertion assessment."
  }).pipe(S.optionalKey),
  purpose: TraitPurpose,
  prelude: TraitPrelude.annotateKey({
    description:
      "Setup for an agent to carry out before the trait is checked, to gather supporting data or trigger side effects; omitted when the trait needs none."
  }).pipe(S.optionalKey),
  body: TraitBody.annotateKey({
    description: "Supporting context from the trait's Markdown body, such as examples, not hidden requirements."
  }).pipe(S.optionalKey)
}).annotate({
  description:
    "A static trait definition with optional subject, segments, match, assertion, prelude, and supporting body."
})

const orderByKey = Order.mapInput(Order.String, ([key]: readonly [string, unknown]) => key)

const replacer = (_: string, value: unknown) =>
  Predicate.isObject(value) && !Array.isArray(value)
    ? Record.fromEntries(Array.sort(Record.toEntries(value), orderByKey))
    : value

export const TraitJson = S.fromJsonString(Trait, { replacer })
export const encodeJson = S.encodeEffect(TraitJson)

export const TraitBytes = S.Uint8Array.pipe(
  S.decodeTo(
    TraitJson,
    SchemaTransformation.transform<string, Uint8Array>({
      encode: (v) => new TextEncoder().encode(v),
      decode: (v) => new TextDecoder().decode(v)
    })
  )
)
export const encodeBytes = S.encodeEffect(TraitBytes)
