import { Schema as S, Struct } from "effect"

import { GlobPatterns } from "../util/GlobPatterns.ts"
import { Reason } from "../util/Reason.ts"
import { RegexPatterns } from "../util/RegexPatterns.ts"
import { replacer } from "../util/replacer.ts"
import { StringFromU8a } from "../util/StringFromU8a.ts"
import { TraitAssertion } from "./TraitAssertion.ts"
import { TraitBody } from "./TraitBody.ts"
import { TraitLineage } from "./TraitLineage.ts"
import { TraitName } from "./TraitName.ts"
import { TraitPrelude } from "./TraitPrelude.ts"
import { TraitPurpose } from "./TraitPurpose.ts"
import { TraitSubject } from "./TraitSubject.ts"

export type TraitFrontmatter = typeof TraitFrontmatter.Type
export const TraitFrontmatter = S.Struct({
  name: TraitName,
  lineage: TraitLineage.annotateKey({
    description:
      "The traits this one descends from and why, such as the trait it was split from, renamed from, or that was merged into it; omitted when it has no predecessors."
  }).pipe(S.optionalKey),
  revision: Reason.annotateKey({
    description:
      "Why the trait was last revised, replaced with each revision; earlier reasons are kept in its history. Omitted until it is first revised."
  }).pipe(S.optionalKey),
  path: GlobPatterns.annotateKey({
    description: "Glob patterns for the files the trait applies to, relative to the workspace root."
  }).pipe(S.optionalKey),
  tool: GlobPatterns.annotateKey({
    description: "Glob patterns for the names of the tool calls the trait applies to."
  }).pipe(S.optionalKey),
  content: RegexPatterns.annotateKey({
    description:
      "Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON."
  }).pipe(S.optionalKey),
  subject: TraitSubject.pipe(S.optionalKey),
  assertion: TraitAssertion.annotateKey({
    description: "The assertion to assess; omitted for guidance-only traits that produce no assertion assessment."
  }).pipe(S.optionalKey),
  purpose: TraitPurpose,
  prelude: TraitPrelude.annotateKey({
    description:
      "Setup for an agent to carry out before the trait is checked, to gather supporting data or trigger side effects; omitted when the trait needs none."
  }).pipe(S.optionalKey)
}).annotate({
  description:
    "A static trait definition with optional subject, match, assertion, prelude, and supporting body, and the history it carries: its lineage and why it was last revised."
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
