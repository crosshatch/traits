import { Schema as S } from "effect"
import * as VariantSchema from "effect/schema/VariantSchema"

import { GlobPatterns, Checks, Reason, RegexPatterns, WorkspacePath } from "../schema/index.ts"

export type TraitName = typeof TraitName.Type
export const TraitName = S.String.check(Checks.isKebabCasePattern).pipe(S.brand("traits/Trait/TraitName")).annotate({
  description: "A descriptive kebab-case trait name starting with a letter, without a redundant trait- prefix."
})

const V = VariantSchema.make({
  variants: ["trait", "frontmatter", "guidance", "criteria", "claim", "revision"],
  defaultVariant: "trait"
})

const Definition = V.Struct({
  /** A descriptive kebab-case trait name starting with a letter, without a redundant trait- prefix. */
  name: TraitName.pipe(V.FieldOnly(["trait", "frontmatter"])),
  /** Glob patterns for the files the trait applies to, relative to the workspace root. */
  path: GlobPatterns.GlobPatterns.annotateKey({
    description: "Glob patterns for the files the trait applies to, relative to the workspace root."
  }).pipe(S.optionalKey, V.FieldOnly(["trait", "frontmatter", "claim"])),
  /** Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON. */
  content: RegexPatterns.RegexPatterns.annotateKey({
    description:
      "Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON."
  }).pipe(S.optionalKey, V.FieldOnly(["trait", "frontmatter", "claim"])),
  /** The kind of artifact, action, transaction, relationship, or situation to identify and assess. */
  subject: S.String.check(Checks.isNonBlankPattern, S.isMaxLength(500))
    .annotateKey({
      description: "The kind of artifact, action, transaction, relationship, or situation to identify and assess."
    })
    .pipe(S.optionalKey),
  /** The assertion to assess; omitted for guidance-only traits that produce no assertion assessment. */
  assertion: S.String.check(Checks.isNonBlankPattern, S.isMaxLength(4_000))
    .annotateKey({
      description: "The assertion to assess; omitted for guidance-only traits that produce no assertion assessment."
    })
    .pipe(S.optionalKey),
  /** What the trait aims to achieve or protect, and why that matters. */
  purpose: Reason.annotateKey({
    description: "What the trait aims to achieve or protect, and why that matters."
  }).pipe(V.FieldExcept(["revision"])),
  /** Instructions for an agent to gather context without editing files before the trait is checked. */
  prelude: S.String.check(Checks.isNonBlankPattern)
    .annotateKey({
      description: "Instructions for an agent to gather context without editing files before the trait is checked."
    })
    .pipe(S.optionalKey, V.FieldOnly(["trait", "frontmatter"])),
  body: S.String.check(Checks.isNonBlankPattern, S.isMaxLength(1_000_000))
    .annotate({
      description: "Arbitrary context to include in the trait check, such as good/bad example diffs."
    })
    .pipe(S.optionalKey, V.FieldOnly(["trait", "guidance", "criteria"])),
  trait: V.Field({ revision: WorkspacePath }),
  reason: Reason.pipe(V.FieldOnly(["revision"]))
})

export type Trait = typeof Trait.Type
export const Trait = V.extract(Definition, "trait").annotate({
  description: "A complete trait definition combining its frontmatter and optional Markdown body."
})

export type TraitFrontmatter = typeof TraitFrontmatter.Type
export const TraitFrontmatter = V.extract(Definition, "frontmatter").annotate({
  description: "The trait's name and purpose, with optional file filters, subject, assertion, and prelude."
})

export type TraitGuidance = typeof TraitGuidance.Type
export const TraitGuidance = V.extract(Definition, "guidance").annotate({
  description: "The trait's requirements, purpose, and supporting context for reviewing findings."
})

export type TraitCriteria = typeof TraitCriteria.Type
export const TraitCriteria = V.extract(Definition, "criteria").annotate({
  description: "The criteria for determining whether a trait applies and its assertion holds."
})

export type TraitClaim = typeof TraitClaim.Type
export const TraitClaim = V.extract(Definition, "claim").annotate({
  description: "What a trait requires and of what, which is all that one trait is compared with another by."
})

export type TraitRevision = typeof TraitRevision.Type
export const TraitRevision = V.extract(Definition, "revision").annotate({
  description:
    "Proposed changes to a trait file's subject or assertion and the reason for them. Omitted fields remain unchanged."
})
