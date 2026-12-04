import { Schema as S, Struct } from "effect"

import { Patterns } from "../util/Patterns.ts"
import { replacer } from "../util/replacer.ts"
import { StringFromU8a } from "../util/StringFromU8a.ts"
import { TraitAssertion } from "./TraitAssertion.ts"
import { TraitBody } from "./TraitBody.ts"
import { TraitDerivation } from "./TraitDerivation.ts"
import { TraitName } from "./TraitName.ts"
import { TraitPrelude } from "./TraitPrelude.ts"
import { TraitPurpose } from "./TraitPurpose.ts"
import { TraitReason } from "./TraitReason.ts"
import { TraitSubject } from "./TraitSubject.ts"

export type TraitFrontmatter = typeof TraitFrontmatter.Type
export const TraitFrontmatter = S.Struct({
  name: TraitName,
  match: Patterns.annotateKey({
    description:
      "The files the trait can apply to, as glob patterns relative to the workspace root; every file when omitted. A file that none of them matches is not checked against the trait at all, which costs nothing, where the subject is judged by a model."
  }).pipe(S.optionalKey),
  subject: TraitSubject.pipe(S.optionalKey),
  assertion: TraitAssertion.annotateKey({
    description: "The assertion to assess; omitted for guidance-only traits that produce no assertion assessment."
  }).pipe(S.optionalKey),
  purpose: TraitPurpose,
  prelude: TraitPrelude.annotateKey({
    description:
      "Setup for an agent to carry out before the trait is checked, to gather supporting data or trigger side effects; omitted when the trait needs none."
  }).pipe(S.optionalKey),
  derived: TraitDerivation.annotateKey({
    description:
      "The traits this one was derived from and why, such as the trait it was split from, renamed from, or that was merged into it; omitted when it was not derived from another."
  }).pipe(S.optionalKey),
  revision: TraitReason.annotateKey({
    description:
      "Why the trait was last revised, replaced with each revision; earlier reasons are kept in its history. Omitted until it is first revised."
  }).pipe(S.optionalKey)
}).annotate({
  description:
    "A static trait definition with optional subject, match, assertion, prelude, and supporting body, and the history it carries: where it was derived from and why it was last revised."
})

export type Trait = typeof Trait.Type
export const Trait = TraitFrontmatter.mapFields(
  Struct.assign({
    body: TraitBody.annotateKey({
      description: "Supporting context from the trait's Markdown body, such as examples, not hidden requirements."
    }).pipe(S.optionalKey)
  })
)

export const TraitJson = S.toCodecJson(TraitFrontmatter)
export const encodeJson = S.encodeEffect(TraitJson, { onExcessProperty: "error" })

export const TraitJsonString = S.fromJsonString(TraitJson, { replacer })
export const encodeJsonString = S.encodeEffect(TraitJsonString)

export const TraitJsonU8a = StringFromU8a.pipe(S.decodeTo(TraitJsonString))
export const encodeU8a = S.encodeEffect(TraitJsonU8a, { onExcessProperty: "error" })
