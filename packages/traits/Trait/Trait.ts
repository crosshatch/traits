import { Schema as S } from "effect"
import * as VariantSchema from "effect/schema/VariantSchema"

import { isKebabCasePattern, isNonBlankPattern } from "../schema/checks.ts"
import { GlobPatterns } from "../schema/GlobPatterns.ts"
import { Reason } from "../schema/Reason.ts"
import { RegexPatterns } from "../schema/RegexPatterns.ts"
import { WorkspaceDirectory } from "../schema/WorkspaceDirectory.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"

export type TraitName = typeof TraitName.Type
export const TraitName = S.String.check(isKebabCasePattern).pipe(S.brand("traits/Trait/TraitName")).annotate({
  description: "A descriptive kebab-case trait name starting with a letter, without a redundant trait- prefix."
})

const V = VariantSchema.make({
  variants: ["trait", "draft", "replacement", "frontmatter", "guidance", "criteria", "revision"],
  defaultVariant: "trait"
})

const Directory = WorkspaceDirectory.annotateKey({
  description:
    "The workspace-relative trait directory or . for the repository root. Required for standalone additions. Edits, renames and splits inherit their location unless a destination is specified."
})

const Definition = V.Struct({
  /** A descriptive kebab-case trait name starting with a letter, without a redundant trait- prefix. */
  name: TraitName.pipe(V.FieldOnly(["trait", "draft", "replacement", "frontmatter"])),
  /** Restrict this metatrait to trait definitions. */
  meta: S.Literal(true)
    .annotateKey({
      description: "True for metatraits that evaluate trait definitions. Absent for ordinary traits."
    })
    .pipe(S.optionalKey, V.FieldOnly(["trait", "draft", "replacement", "frontmatter"])),
  /** Glob patterns for the files the trait applies to, relative to the workspace root. */
  path: GlobPatterns.annotateKey({
    description: "Glob patterns for the files the trait applies to, relative to the workspace root."
  }).pipe(S.optionalKey, V.FieldOnly(["trait", "draft", "replacement", "frontmatter"])),
  /** Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON. */
  content: RegexPatterns.annotateKey({
    description:
      "Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON."
  }).pipe(S.optionalKey, V.FieldOnly(["trait", "draft", "replacement", "frontmatter"])),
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
  purpose: Reason.annotateKey({
    description: "What the trait aims to achieve or protect, and why that matters."
  }).pipe(V.FieldExcept(["revision"])),
  /** Instructions for an agent to gather context without editing files before the trait is checked. */
  prelude: S.String.check(isNonBlankPattern)
    .annotateKey({
      description: "Instructions for an agent to gather context without editing files before the trait is checked."
    })
    .pipe(S.optionalKey, V.FieldOnly(["trait", "draft", "replacement", "frontmatter"])),
  body: S.String.check(isNonBlankPattern, S.isMaxLength(1_000_000))
    .annotate({
      description: "Arbitrary context to include in the trait evaluation, such as good/bad example diffs."
    })
    .pipe(S.optionalKey, V.FieldOnly(["trait", "draft", "replacement", "guidance"])),
  trait: V.Field({ revision: WorkspacePath }),
  reason: Reason.pipe(V.FieldOnly(["revision"])),
  directory: V.Field({ draft: Directory, replacement: Directory.pipe(S.optionalKey) })
})

export type Trait = typeof Trait.Type
export const Trait = V.extract(Definition, "trait").annotate({
  description: "A complete trait definition combining its frontmatter and optional Markdown body."
})

/** Placement is part of the proposed edit, never the saved frontmatter. */
export type TraitDraft = typeof TraitDraft.Type
export const TraitDraft = V.extract(Definition, "draft").annotate({
  description: "A proposed trait definition with an explicit destination directory."
})

export type TraitReplacement = typeof TraitReplacement.Type
export const TraitReplacement = V.extract(Definition, "replacement")

export type TraitFrontmatter = typeof TraitFrontmatter.Type
export const TraitFrontmatter = V.extract(Definition, "frontmatter").annotate({
  description:
    "The trait's name and purpose, with optional metatrait scope, file filters, subject, assertion, and prelude."
})

export type TraitGuidance = typeof TraitGuidance.Type
export const TraitGuidance = V.extract(Definition, "guidance").annotate({
  description: "The trait's requirements, purpose, and supporting context for reviewing findings."
})

export type TraitCriteria = typeof TraitCriteria.Type
export const TraitCriteria = V.extract(Definition, "criteria").annotate({
  description: "The criteria for determining whether a trait applies and its assertion holds."
})

export type TraitRevision = typeof TraitRevision.Type
export const TraitRevision = V.extract(Definition, "revision").annotate({
  description:
    "Proposed changes to a trait file's subject or assertion and the reason for them. Omitted fields remain unchanged."
})
