import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as String from "effect/String"
import type * as Markdown from "effect/ui/html/Markdown"

/** The text of inline Markdown, without its formatting. */
export const plainText = (content: ReadonlyArray<Markdown.Inline>): string =>
  Array.join(
    Array.map(content, (node) => {
      switch (node._tag) {
        case "Text":
        case "InlineCode":
          return node.value
        case "HardBreak":
          return " "
        case "Image":
          return node.alt
        case "Emphasis":
        case "Strong":
        case "Strikethrough":
        case "Link":
        case "InlineIsland":
          return plainText(node.content)
      }
    }),
    ""
  )

export interface Anchor {
  readonly id: string
  readonly text: string
  readonly level: Markdown.HeadingLevel
}

/**
 * The anchor of each heading in a document, keyed by its node. A repeated
 * slug takes `-1`, `-2` and so on, as on GitHub.
 */
export const anchors = (document: Markdown.Document): ReadonlyMap<Markdown.Heading, Anchor> => {
  const seen = new Map<string, number>()
  const result = new Map<Markdown.Heading, Anchor>()
  for (const block of document.blocks) {
    if (block._tag !== "Heading") {
      continue
    }
    const text = plainText(block.content)
    // GitHub's anchor for a heading, so the docs' existing `#…` links resolve:
    // lowercase, punctuation dropped, each space a hyphen.
    const base = pipe(
      text,
      String.toLowerCase,
      String.trim,
      String.replace(/[^\p{L}\p{N}\s_-]/gu, ""),
      String.replace(/\s/gu, "-")
    )
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    result.set(block, { id: count === 0 ? base : `${base}-${count}`, text, level: block.level })
  }
  return result
}

/** The headings an "On this page" list shows: levels two and three. */
export const outline = (document: Markdown.Document): ReadonlyArray<Anchor> =>
  Array.filter([...anchors(document).values()], (anchor) => anchor.level === 2 || anchor.level === 3)
