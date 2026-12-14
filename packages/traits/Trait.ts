import { Schema as S, Struct } from "effect"

import { isKebabCasePattern } from "./util/checks/isKebabCasePattern.ts"
import { isNonBlankPattern } from "./util/checks/isNonBlankPattern.ts"
import { GlobPatterns } from "./util/GlobPatterns.ts"
import { RegexPatterns } from "./util/RegexPatterns.ts"
import { replacer } from "./util/replacer.ts"
import { RevisionReason } from "./util/RevisionReason.ts"
import { StringFromU8a } from "./util/StringFromU8a.ts"

export type TraitName = typeof TraitName.Type
export const TraitName = S.String.check(isKebabCasePattern).pipe(S.brand("traits/Trait/TraitName")).annotate({
  description: "A descriptive kebab-case trait name starting with a letter, without a redundant trait- prefix."
})

export type TraitFrontmatter = typeof TraitFrontmatter.Type
export const TraitFrontmatter = S.Struct({
  /** A descriptive kebab-case trait name starting with a letter, without a redundant trait- prefix. */
  name: TraitName,
  /** The traits this one descends from, by name, as they stood when it did. */
  parents: S.NonEmptyArray(TraitName)
    .annotateKey({ description: "The traits this one descends from, by name, as they stood when it did." })
    .pipe(S.optionalKey),
  /** Why the trait was last revised, replaced with each revision; earlier reasons are kept in its history. Omitted until it is first revised. */
  revision: RevisionReason.annotateKey({
    description:
      "Why the trait was last revised, replaced with each revision; earlier reasons are kept in its history. Omitted until it is first revised."
  }).pipe(S.optionalKey),
  /** Glob patterns for the files the trait applies to, relative to the workspace root. */
  path: GlobPatterns.annotateKey({
    description: "Glob patterns for the files the trait applies to, relative to the workspace root."
  }).pipe(S.optionalKey),
  /** Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON. */
  content: RegexPatterns.annotateKey({
    description:
      "Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON."
  }).pipe(S.optionalKey),
  /** The kind of artifact, action, transaction, relationship, or situation to identify and assess. */
  subject: S.String.check(isNonBlankPattern, S.isMaxLength(500))
    .annotateKey({
      description: "The kind of artifact, action, transaction, relationship, or situation to identify and assess."
    })
    .pipe(S.optionalKey),
  /** The assertion to assess; omitted for guidance-only traits that produce no assertion assessment. */
  assertion: S.String.check(isNonBlankPattern, S.isMaxLength(4_000))
    .annotateKey({
      description: "The assertion to assess; omitted for guidance-only traits that produce no assertion assessment."
    })
    .pipe(S.optionalKey),
  /** What the trait aims to achieve or protect, and why that matters. */
  purpose: S.String.check(isNonBlankPattern, S.isMaxLength(2_000)).annotateKey({
    description: "What the trait aims to achieve or protect, and why that matters."
  }),
  /** Setup for an agent to carry out before the trait is checked, to gather supporting data or trigger side effects; omitted when the trait needs none. */
  prelude: S.NonEmptyArray(S.String)
    .annotateKey({
      description:
        "Setup for an agent to carry out before the trait is checked, to gather supporting data or trigger side effects; omitted when the trait needs none."
    })
    .pipe(S.optionalKey)
}).annotate({
  description:
    "A static trait definition with optional subject, match, assertion, prelude, and supporting body, and the history it carries: its lineage and why it was last revised."
})

export type Trait = typeof Trait.Type
export const Trait = TraitFrontmatter.mapFields(
  Struct.assign({
    body: S.String.check(isNonBlankPattern, S.isMaxLength(1_000_000))
      .annotate({
        description: "Arbitrary context to include in the trait evaluation, such as good/bad example diffs."
      })
      .pipe(S.optionalKey)
  })
)

export const TraitJson = S.toCodecJson(TraitFrontmatter)
export const encodeJson = S.encodeEffect(TraitJson, { onExcessProperty: "error" })

export const TraitJsonString = S.fromJsonString(TraitJson, { replacer })
export const encodeJsonString = S.encodeEffect(TraitJsonString)

export const TraitJsonU8a = StringFromU8a.pipe(S.decodeTo(TraitJsonString))
export const encodeU8a = S.encodeEffect(TraitJsonU8a, { onExcessProperty: "error" })
