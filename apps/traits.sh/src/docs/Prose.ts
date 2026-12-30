/* oxlint-disable max-params -- Markdown.view and Markdown.islandsFor call each renderer with the node and its rendered content as separate arguments. */
import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import type * as Html from "effect/ui/html/Html"
import * as Markdown from "effect/ui/html/Markdown"

import { OutArrow } from "../components/OutArrow.ts"
import { TraitSpecimen } from "../components/TraitAnatomy.ts"
import { SiteRoute } from "../routes.ts"
import { Callout } from "./Callout.ts"
import { CodeBlock } from "./CodeBlock.ts"
import * as Docs from "./Docs.ts"
import { anchors } from "./Headings.ts"
import { Tabs } from "./Tabs.ts"
import { DocIslands } from "./Vocabulary.ts"

export const resolveLink = (url: string): { readonly href: string; readonly external: boolean } => {
  const link = pipe(
    url,
    S.decodeUnknownOption(
      S.TemplateLiteralParser([
        S.Union([
          S.Literal(""),
          S.TemplateLiteral([
            "https://github.com/crosshatch/traits/blob/",
            S.String.check(S.isPattern(/^[\w.-]+$/u)),
            "/packages/traits/docs/"
          ])
        ]),
        S.String.check(S.isPattern(/^[\w-]+$/u)),
        ".md",
        S.Union([S.Literal(""), S.TemplateLiteral(["#", S.String.check(S.isPattern(/^[\w-]*$/u))])])
      ])
    ),
    Option.getOrUndefined
  )
  if (link !== undefined) {
    const [, slug, , hash] = link
    if (Option.isSome(Docs.find(slug))) {
      return { href: `${SiteRoute.Doc.href({ params: { slug } })}${hash}`, external: false }
    }
  }
  return { href: url, external: /^https?:/u.test(url) }
}

const headingClass: Record<Markdown.HeadingLevel, string> = {
  1: "mt-14 mb-5 text-[2rem] leading-[1.1] tracking-[-0.045em]",
  2: "mt-16 mb-4 text-[1.75rem] leading-[1.12] tracking-[-0.045em]",
  3: "mt-10 mb-3 text-[1.3rem] leading-[1.25] tracking-[-0.03em]",
  4: "mt-8 mb-2 text-body font-medium",
  5: "mt-6 mb-2 text-body font-medium",
  6: "mt-6 mb-2 text-body font-medium"
}

const headingTags = {
  1: "h1",
  2: "h2",
  3: "h3",
  4: "h4",
  5: "h5",
  6: "h6"
} as const

/** Renders a doc's Markdown in the Traits design language. */
export const Prose = <M>(h: Html.H<M>, document: Markdown.Document) => {
  const ids = anchors(document)
  const tabLabels = tabsIn(document.blocks)
  return Markdown.view(h, document, {
    views: {
      Heading: (h, heading, content) => {
        const anchor = ids.get(heading)
        return h[headingTags[heading.level]]
          .class(
            "doc-heading group relative -mx-2 scroll-mt-20 px-2 font-medium text-balance",
            headingClass[heading.level]
          )
          .id(anchor?.id ?? "")
          .children(
            content,
            anchor !== undefined &&
              h.a
                .class(
                  "ml-[0.4em] font-mono text-[0.7em] text-accent no-underline opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                )
                .attrs({ href: `#${anchor.id}`, "aria-label": `Link to “${anchor.text}”` })
                .children("#")
          )
      },
      Paragraph: (h, _paragraph, content) => h.p.class("text-[1.0625rem] leading-[1.75]").children(content),
      InlineCode: (h, props) =>
        h.code
          .class("bg-fill-strong/70 px-[0.35em] py-[0.12em] font-mono text-[0.86em] text-ink wrap-anywhere")
          .children(props.value),
      Link: (h, link, content) => {
        const { href, external } = resolveLink(link.url)
        return h.a
          .class("doc-link text-accent no-underline hover:underline [&_code]:text-accent")
          .attrs(external ? { href, target: "_blank", rel: "noopener noreferrer" } : { href })
          .children(content, external && OutArrow(h))
      },
      CodeBlock: (h, node, index) =>
        CodeBlock(h, {
          key: `code-${index}`,
          props: { language: Option.getOrElse(node.language, () => ""), code: node.value }
        }),
      List: (h, list, items) =>
        (list.isOrdered ? h.ol : h.ul)
          .class(
            "my-4 pl-6 marker:text-accent",
            list.isOrdered ? "list-decimal marker:font-mono marker:text-[0.9em]" : "list-['–__']"
          )
          .attrs(Option.match(list.startNumber, { onNone: () => ({}), onSome: (start) => ({ start: `${start}` }) }))
          .children(items),
      ListItem: (h, _item, blocks) =>
        h.li.class("my-3 pl-1 text-[1.0625rem] leading-[1.75] *:my-4 *:first:mt-0 *:last:mb-0").children(blocks),
      Blockquote: (h, _quote, blocks) =>
        h.blockquote
          .class(
            "my-8 border-l-2 border-ink py-1 pl-6 font-serif text-[1.25em] leading-[1.45] text-muted italic *:my-0"
          )
          .children(blocks),
      ThematicBreak: (h) => h.hr.class("my-10 border-rule"),
      Table: (h, _table, header, rows) =>
        h.div
          .class("my-6 overflow-x-auto")
          .children(
            h.table
              .class("w-full border-separate border-spacing-0 text-note")
              .children(
                h.thead.class("[&_th]:border-b [&_th]:border-ink").children(header),
                h.tbody.class("[&_tr:not(:last-child)_td]:border-b [&_td]:border-rule").children(rows)
              )
          ),
      TableRow: (h, _row, cells) => h.tr.children(cells),
      TableCell: (h, _cell, content, alignment, isHeader) =>
        (isHeader ? h.th : h.td)
          .class(
            "px-3 py-2 align-top leading-[1.55]",
            isHeader && "font-mono text-small font-medium tracking-[0.04em] text-muted",
            { None: "text-left", Left: "text-left", Center: "text-center", Right: "text-right" }[alignment]
          )
          .children(content)
    },
    islands: Markdown.islandsFor(DocIslands, {
      Callout: (h, { title, tone }, content) => Callout(h, { tone: tone ?? "note", title, content }),
      Tabs: (h, _attributes, content, index) =>
        Tabs(h, {
          key: `tabs-${index}`,
          props: { id: `tabs-${index}`, labels: tabLabels[index] ?? [] },
          slots: { panels: content }
        }),
      Tab: (h, props, content) =>
        h.div.class("[&>*:first-child]:mt-0").attrs({ role: "tabpanel", "aria-label": props.label }).children(content),
      TraitSpecimen: (h) => h.div.class("my-10").children(TraitSpecimen(h, {}))
    })
  }).class("doc-prose min-w-0")
}

// The labels of each `::::Tabs`, in document order, from its `:::Tab` panels.
const tabsIn = (blocks: ReadonlyArray<Markdown.Block>): Array<ReadonlyArray<string>> =>
  Array.flatMap(blocks, (block) => {
    if (block._tag !== "Island") {
      return []
    }
    if (block.name !== "Tabs") {
      return tabsIn(block.blocks)
    }
    return [
      Array.flatMap(block.blocks, (panel) =>
        panel._tag === "Island" && panel.name === "Tab" ? [panel.attributes.label ?? ""] : []
      ),
      ...tabsIn(block.blocks)
    ]
  })
