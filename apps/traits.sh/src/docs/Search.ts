import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as String from "effect/String"
import type * as Markdown from "effect/ui/html/Markdown"

import { SiteRoute } from "../routes.ts"
import { docs } from "./Docs.ts"
import { anchors, plainText } from "./Headings.ts"

// A search over the docs that runs in the browser: the pages are already in
// the bundle, so the index is built from them where it is needed. Each page
// splits at its headings, so a result can link to the part that matched.

export interface Entry {
  readonly section: string
  readonly page: string
  readonly heading: string | undefined
  readonly href: string
  readonly text: string
  readonly haystack: string
}

const blockText = (block: Markdown.Block): string => {
  switch (block._tag) {
    case "Heading":
    case "Paragraph":
      return plainText(block.content)
    case "CodeBlock":
      return block.value
    case "List":
      return Array.join(
        Array.map(block.items, (item) => Array.join(Array.map(item.blocks, blockText), " ")),
        " "
      )
    case "Blockquote":
    case "Island":
      return Array.join(Array.map(block.blocks, blockText), " ")
    case "Table":
      return Array.join(
        Array.map([block.headerRow, ...block.bodyRows], (row) =>
          Array.join(
            Array.map(row.cells, (cell) => plainText(cell.content)),
            " "
          )
        ),
        " "
      )
    case "ThematicBreak":
      return ""
  }
}

interface Section {
  readonly heading: string | undefined
  readonly id: string | undefined
  readonly parts: Array<string>
}

const entries: ReadonlyArray<Entry> = Array.flatMap(docs, (doc) => {
  const ids = anchors(doc.document)
  const href = SiteRoute.Doc.href({ params: { slug: doc.slug } })
  const found: Array.NonEmptyArray<Section> = [
    { heading: undefined, id: undefined, parts: [doc.frontmatter.description] }
  ]
  for (const block of doc.document.blocks) {
    const anchor = block._tag === "Heading" ? ids.get(block) : undefined
    if (anchor !== undefined && anchor.level <= 3) {
      found.push({ heading: anchor.text, id: anchor.id, parts: [] })
    } else {
      Array.lastNonEmpty(found).parts.push(blockText(block))
    }
  }
  return Array.map(found, ({ heading, id, parts }) => {
    const text = pipe(Array.join(parts, " "), String.replace(/\s+/gu, " "), String.trim)
    return {
      section: doc.frontmatter.section,
      page: doc.frontmatter.title,
      heading,
      href: id === undefined ? href : `${href}#${id}`,
      text,
      haystack: String.toLowerCase(`${doc.frontmatter.title} ${heading ?? ""} ${text}`)
    }
  })
})

const count = (haystack: string, term: string) => Array.length(String.split(haystack, term)) - 1

export interface Result {
  readonly entry: Entry
  /** The text around the first match, split so odd parts are the matches. */
  readonly snippet: ReadonlyArray<string>
}

const snippetOf = (text: string, terms: ReadonlyArray<string>): ReadonlyArray<string> => {
  const lower = String.toLowerCase(text)
  const first = Math.min(...Array.getSomes(Array.map(terms, (term) => String.indexOf(lower, term))), text.length)
  const rough = first === text.length ? 0 : Math.max(0, first - 40)
  // Start on a word, not inside one.
  const start =
    rough === 0
      ? 0
      : Math.min(
          first,
          Option.match(String.indexOf(String.slice(text, rough), " "), {
            onNone: () => rough,
            onSome: (at) => rough + at + 1
          })
        )
  const window = String.slice(text, start, start + 140)
  const shown = `${start > 0 ? "…" : ""}${window}${start + 140 < text.length ? "…" : ""}`
  return String.split(
    shown,
    new RegExp(`(${Array.join(Array.map(terms, String.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")), "|")})`, "iu")
  )
}

const byScore = Order.flip(Order.mapInput(Order.Number, (scored: { readonly score: number }) => scored.score))

export const most = 8

/** The best sections for a query: every word must appear; titles and headings weigh most. */
export const search = (query: string): ReadonlyArray<Result> => {
  const terms = pipe(query, String.toLowerCase, String.split(/\s+/u), Array.filter(String.isNonEmpty))
  if (!Array.isReadonlyArrayNonEmpty(terms)) {
    return []
  }
  return pipe(
    entries,
    Array.flatMap((entry) => {
      if (!Array.every(terms, (term) => String.includes(entry.haystack, term))) {
        return []
      }
      const title = String.toLowerCase(entry.page)
      const heading = entry.heading === undefined ? "" : String.toLowerCase(entry.heading)
      return [
        {
          entry,
          score: Array.reduce(
            terms,
            entry.heading === undefined ? 1 : 0,
            (sum, term) =>
              sum + 10 * count(title, term) + 6 * count(heading, term) + Math.min(count(entry.haystack, term), 5)
          )
        }
      ]
    }),
    Array.sort(byScore),
    Array.take(most),
    Array.map(({ entry }) => ({ entry, snippet: snippetOf(entry.text, terms) }))
  )
}
