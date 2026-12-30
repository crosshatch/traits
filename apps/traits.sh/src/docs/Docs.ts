import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as String from "effect/String"
import * as Markdown from "effect/ui/html/Markdown"

import * as Vocabulary from "./Vocabulary.ts"

export interface Doc {
  readonly frontmatter: Vocabulary.DocFrontmatter
  readonly slug: string
  readonly document: Markdown.Document
}

// The page's title is its frontmatter's, so its own first `#` heading goes.
const withoutTitle = (document: Markdown.Document): Markdown.Document => {
  const [first, ...rest] = document.blocks
  return first?._tag === "Heading" && first.level === 1 ? { blocks: rest } : document
}

const bySectionThenOrder = Order.combine(
  Order.mapInput(Order.Number, (doc: Doc) => Vocabulary.sections.indexOf(doc.frontmatter.section)),
  Order.mapInput(Order.Number, (doc: Doc) => doc.frontmatter.order)
)

/** Every page, in reading order. */
export const docs: ReadonlyArray<Doc> = Array.sort(
  Array.flatMap(
    Record.toEntries(
      import.meta.glob<{ readonly default: unknown; readonly frontmatter: unknown }>(
        "../../../../packages/traits/docs/*.md",
        { eager: true }
      )
    ),
    ([path, module]) =>
      Option.toArray(
        pipe(
          module.frontmatter,
          S.decodeUnknownOption(Vocabulary.DocFrontmatter),
          Option.map((frontmatter) => ({
            frontmatter,
            slug: pipe(path, String.split("/"), Array.lastNonEmpty, String.slice(0, -".md".length)),
            document: pipe(module.default, Markdown.decodeDocument, withoutTitle)
          }))
        )
      )
  ),
  bySectionThenOrder
)

export const find = (slug: string): Option.Option<Doc> => Array.findFirst(docs, (doc) => doc.slug === slug)

/** The pages of each section, in order, leaving out empty sections. */
export const bySection: ReadonlyArray<readonly [Vocabulary.Section, ReadonlyArray<Doc>]> = pipe(
  Vocabulary.sections,
  Array.map((section) => [section, Array.filter(docs, (doc) => doc.frontmatter.section === section)] as const),
  Array.filter(([, pages]) => Array.isReadonlyArrayNonEmpty(pages))
)

/** The pages before and after this one in reading order. */
export const neighbours = (slug: string) => {
  const index = Option.getOrElse(
    Array.findFirstIndex(docs, (doc) => doc.slug === slug),
    () => -1
  )
  return { previous: Array.get(docs, index - 1), next: Array.get(docs, index + 1) }
}
