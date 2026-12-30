import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"
import * as Head from "effect/ui/Head"
import * as Html from "effect/ui/html/Html"
import * as Subscription from "effect/ui/Subscription"
import * as UiSchema from "effect/ui/UiSchema"

import { eyebrow } from "../../components/Classes.ts"
import { OutArrow } from "../../components/OutArrow.ts"
import { docSource } from "../../components/Start.ts"
import * as Docs from "../../docs/Docs.ts"
import { outline } from "../../docs/Headings.ts"
import { Prose } from "../../docs/Prose.ts"
import { pageHead } from "../../head.ts"
import { SiteRoute } from "../../routes.ts"
import { NotFoundView } from "../NotFound.ts"
import { DocsLayout } from "./DocsLayout.ts"

const Neighbour = <M>(
  h: Html.H<M>,
  {
    label,
    doc,
    align
  }: { readonly label: string; readonly doc: Option.Option<Docs.Doc>; readonly align: "left" | "right" }
) =>
  Option.match(doc, {
    onNone: () => h.span(),
    onSome: (doc) =>
      h.a
        .class(
          "group block border-t border-ink pt-4 pb-2 text-ink no-underline hover:text-accent",
          align === "right" && "text-right"
        )
        .attr("href", SiteRoute.Doc.href({ params: { slug: doc.slug } }))
        .children(
          h.span
            .class(eyebrow, "block text-eyebrow text-muted")
            .children(align === "left" ? `← ${label}` : `${label} →`),
          h.span
            .class("mt-1 block text-lead font-medium tracking-[-0.025em] transition-colors group-hover:text-accent")
            .children(doc.frontmatter.title)
        )
  })

const DocPageMessage = UiSchema.TaggedEnum({
  ScrolledToHeading: { heading: S.String.pipe(S.NullOr) }
})

const readingLine = 96

const currentHeading = () =>
  Array.findLast(
    document.querySelectorAll<HTMLElement>("h2.doc-heading[id], h3.doc-heading[id]"),
    (element) => element.getBoundingClientRect().top <= readingLine
  ).pipe(
    Option.map((heading) => heading.id),
    Option.getOrNull
  )

const TrackHeading = Subscription.make(
  "heading",
  Stream.suspend(() =>
    Stream.merge(
      Stream.fromEventListener(window, "scroll", { passive: true }),
      Stream.fromEventListener(window, "resize")
    )
  ).pipe(
    Stream.prepend([undefined]),
    Stream.map(currentHeading),
    Stream.changes,
    Stream.map((heading) => DocPageMessage.ScrolledToHeading({ heading }))
  )
)

/** One page of the docs, by its slug. */
export const DocPage = Html.component({
  name: "DocPage",
  props: S.Struct({ slug: S.String }),
  model: S.Struct({ heading: S.String.pipe(S.NullOr) }),
  message: DocPageMessage
}).make({
  init: () => ({ heading: null }),
  update: {
    ScrolledToHeading: ($, { heading }) => $.evolve({ heading })
  },
  subscriptions: () => [TrackHeading],
  head: ($) =>
    Option.match(Docs.find($.props.slug), {
      onNone: () => [Head.title("Page not found")],
      onSome: (doc) =>
        pageHead({
          title: doc.frontmatter.title,
          description: doc.frontmatter.description,
          href: SiteRoute.Doc.href({ params: { slug: doc.slug } })
        })
    }),
  view: (h, model) =>
    Option.match(Docs.find(h.props.slug), {
      onNone: () => DocsLayout(h, { current: undefined, outline: [], active: null, content: [NotFoundView(h)] }),
      onSome: (doc) => {
        const { next, previous } = Docs.neighbours(doc.slug)
        return DocsLayout(h, {
          current: doc.slug,
          outline: outline(doc.document),
          active: model.heading,
          content: [
            h.h1
              .class(
                "mt-0 mb-4 text-[clamp(2.6rem,6vw,3.75rem)] leading-[1.02] font-medium tracking-[-0.055em] max-sm:text-[2.2rem]"
              )
              .children(doc.frontmatter.title),
            h.p
              .class("mt-0 mb-10 border-b border-rule pb-8 text-[1.25rem] leading-[1.45] tracking-[-0.02em] text-muted")
              .children(doc.frontmatter.description),
            Prose(h, doc.document),
            h.div
              .class(
                "mt-16 flex flex-wrap items-center justify-center gap-4 border-t border-rule pt-5 font-mono text-small text-muted print:hidden"
              )
              .children(
                h.a
                  .class("text-muted no-underline hover:text-accent")
                  .attrs({ href: docSource(doc.slug), target: "_blank", rel: "noopener noreferrer" })
                  .children("Edit this page", OutArrow(h))
              ),
            h.nav
              .class("mt-10 grid grid-cols-2 gap-4 max-sm:grid-cols-1 print:hidden")
              .attr("aria-label", "Previous and next pages")
              .children(
                Neighbour(h, { label: "Previous", doc: previous, align: "left" }),
                Neighbour(h, { label: "Next", doc: next, align: "right" })
              )
          ]
        })
      }
    })
})
