import * as Array from "effect/Array"
import * as S from "effect/Schema"
import * as Html from "effect/ui/html/Html"

import { eyebrow } from "../../components/Classes.ts"
import * as Docs from "../../docs/Docs.ts"
import { pageHead } from "../../head.ts"
import { SiteRoute } from "../../routes.ts"
import { DocsLayout } from "./DocsLayout.ts"

/** `/docs`: every page, by section. */
export const DocsIndex = Html.component({
  name: "DocsIndex",
  model: S.Struct({}),
  message: S.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  head: () =>
    pageHead({
      title: "Docs",
      description: "Learn the loop, write traits, and run Traits in your agent and in CI.",
      href: SiteRoute.DocsIndex.href()
    }),
  view: (h) =>
    DocsLayout(h, {
      current: undefined,
      outline: [],
      active: null,
      content: [
        h.h1
          .class("mt-0 mb-5 text-[clamp(3rem,8vw,4.75rem)] leading-[0.98] font-medium tracking-[-0.06em]")
          .children("Docs"),
        h.p
          .class("mt-0 mb-16 max-w-[32rem] text-[1.25rem] leading-[1.45] tracking-[-0.02em] text-muted")
          .children("Learn the loop, write traits, and run Traits in your agent and in CI."),
        ...Array.map(Docs.bySection, ([section, pages]) =>
          h.section
            .class("mb-14")
            .key(section)
            .children(
              h.div
                .class("mb-4 flex items-baseline justify-between gap-4")
                .children(
                  h.h2.class("m-0 text-[1.4rem] font-medium tracking-[-0.035em]").children(section),
                  h.span
                    .class(eyebrow, "text-eyebrow text-faint")
                    .children(`${pages.length} ${pages.length === 1 ? "page" : "pages"}`)
                ),
              h.div.class("grid grid-cols-2 gap-x-8 gap-y-6 max-sm:grid-cols-1").children(
                ...Array.map(pages, (doc) =>
                  h.a
                    .class("group block border-t border-ink pt-4 no-underline")
                    .key(doc.slug)
                    .attr("href", SiteRoute.Doc.href({ params: { slug: doc.slug } }))
                    .children(
                      h.span
                        .class(
                          "block text-lead font-medium tracking-[-0.025em] text-ink transition-colors group-hover:text-accent"
                        )
                        .children(doc.frontmatter.title),
                      h.span
                        .class("mt-1 block text-note leading-[1.55] text-muted")
                        .children(doc.frontmatter.description)
                    )
                )
              )
            )
        )
      ]
    })
})
