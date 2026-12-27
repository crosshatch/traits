import { Schema as S } from "effect"

// The docs' Markdown vocabulary, shared by vite.config.ts and the pages. It
// imports no components, so the Vite config can load it.

/** The sidebar's sections, in order. */
export const sections = [
  "Get started",
  "Writing traits",
  "Teaching your agent",
  "Checking",
  "Coherence",
  "Running Traits",
  "Reference"
] as const

export const Section = S.Literals(sections)
export type Section = typeof Section.Type

/** Flat `key: value` lines between `---` fences. Values are strings. */
export const DocFrontmatter = S.Struct({
  title: S.String,
  description: S.String,
  section: Section,
  order: S.FiniteFromString
})
export type DocFrontmatter = typeof DocFrontmatter.Type

/**
 * Components placed in the prose:
 *
 * - `:::Callout{tone="note|tip|warning" title="…"}` around blocks.
 * - `::::Tabs` around `:::Tab{label="…"}` panels.
 * - `::TraitSpecimen`, the annotated trait from the landing page.
 */
export const DocIslands = {
  Callout: S.Struct({
    tone: S.Literals(["note", "tip", "warning"]).pipe(S.optionalKey),
    title: S.String.pipe(S.optionalKey)
  }),
  Tabs: S.Struct({}),
  Tab: S.Struct({ label: S.String }),
  TraitSpecimen: S.Struct({})
}
