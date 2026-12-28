import { Array } from "effect"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

import { eyebrow } from "../../components/Classes.ts"
import { Footer } from "../../components/Footer.ts"
import { Mark } from "../../components/Mark.ts"
import { Socials } from "../../components/Socials.ts"
import { ThemeToggle } from "../../components/ThemeToggle.ts"
import * as Docs from "../../docs/Docs.ts"
import type { Anchor } from "../../docs/Headings.ts"
import { SearchBox } from "../../docs/SearchBox.ts"
import { SiteRoute } from "../../routes.ts"

const Home = <M>(h: Html.H<M>) =>
  h.a
    .class("mr-2 leading-0 no-underline")
    .attrs({ href: SiteRoute.Landing.href(), "aria-label": "Traits home" })
    .children(Mark(h, "size-6"))

// The sections and their pages. `current` is the page's slug, if any.
const Pages = <M>(h: Html.H<M>, current: string | undefined) =>
  h.div.class("grid gap-7").children(
    ...Array.map(Docs.bySection, ([section, pages]) =>
      h.div.key(section).children(
        h.h2.class(eyebrow, "m-0 mb-2.5 text-eyebrow text-accent").children(section),
        h.ul.class("m-0 ml-1 grid list-none border-l border-rule p-0").children(
          ...Array.map(pages, (doc) =>
            h.li.key(doc.slug).children(
              h.a
                .class(
                  "-ml-px block border-l-2 border-transparent py-[0.22rem] pr-3 pl-4 text-[0.9rem] leading-[1.4] text-muted no-underline transition-colors",
                  "hover:text-ink aria-[current=page]:border-accent aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent"
                )
                .attrs({
                  href: SiteRoute.Doc.href({ params: { slug: doc.slug } }),
                  "aria-current": doc.slug === current ? "page" : undefined
                })
                .children(doc.title)
            )
          )
        )
      )
    )
  )

// The bar across the top on wide screens: the mark, search across the rest,
// and the theme at the end.
const TopBar = <M>(h: Html.H<M>) =>
  h.header
    .class(
      "sticky top-0 z-5 col-span-full row-start-1 grid h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-stretch gap-x-5 px-7",
      "border-b border-rule bg-paper/85 backdrop-blur-md max-lg:hidden print:hidden"
    )
    .children(
      h.div.class("flex items-center").children(Home(h)),
      SearchBox(h, { key: "docs-search", props: { shortcut: true } }),
      h.div
        .class(
          "-mr-7 -ml-5 flex [&>button]:h-full [&>button]:w-auto [&>button]:px-7 [&>button]:transition-colors",
          "[&>button]:hover:bg-fill [&>button]:focus-visible:bg-fill"
        )
        .children(ThemeToggle(h, { key: "docs-theme" }))
    )

const Elsewhere = <M>(h: Html.H<M>, key: string) =>
  h.div
    .class("flex items-center justify-between border-b border-rule pb-4")
    .children(Socials(h), ThemeToggle(h, { key }))

// The rail on wide screens: the community links, then the page's headings.
const Rail = <M>(h: Html.H<M>, options: { readonly outline: ReadonlyArray<Anchor>; readonly active: string | null }) =>
  h.aside
    .class(
      "sticky top-14 col-start-3 row-start-2 grid max-h-[calc(100svh-3.5rem)] gap-10 self-start overflow-y-auto py-10 pr-6 pl-8 max-xl:hidden print:hidden scrollbar-block"
    )
    .children(Socials(h, { stacked: true }), OnThisPage(h, options))

const OnThisPage = <M>(
  h: Html.H<M>,
  { outline, active }: { readonly outline: ReadonlyArray<Anchor>; readonly active: string | null }
) =>
  outline.length > 1 &&
  h.nav.attr("aria-label", "On this page").children(
    h.h2.class(eyebrow, "m-0 mb-3 text-eyebrow text-muted").children("On this page"),
    h.ul.class("m-0 grid list-none border-l border-rule p-0").children(
      ...Array.map(outline, (anchor) =>
        h.li.key(anchor.id).children(
          h.a
            .class(
              "-ml-px block border-l-2 border-transparent py-[0.2rem] pr-2 text-[0.85rem] leading-[1.45] text-muted no-underline transition-colors duration-200 hover:text-ink",
              "aria-[current=location]:border-accent aria-[current=location]:text-accent",
              anchor.level === 3 ? "pl-7" : "pl-4"
            )
            .attrs({ href: `#${anchor.id}`, "aria-current": anchor.id === active ? "location" : undefined })
            .children(anchor.text)
        )
      )
    )
  )

/**
 * The frame of every docs page: the sections down the left, the page in the
 * middle, and its headings on the right on wide screens. Below `lg` the
 * sections fold into a menu at the top.
 */
export const DocsLayout = <M>(
  h: Html.H<M>,
  options: {
    readonly current: string | undefined
    readonly outline: ReadonlyArray<Anchor>
    readonly active: string | null
    readonly content: ReadonlyArray<View.Content<M> | false>
  }
) =>
  h.div
    .class(
      "grid min-h-svh grid-cols-[17rem_minmax(0,1fr)_17rem] lg:grid-rows-[auto_1fr]",
      "max-xl:grid-cols-[17rem_minmax(0,1fr)] max-lg:grid-cols-1"
    )
    .children(
      h.aside
        .class(
          "sticky top-14 row-start-2 flex h-[calc(100svh-3.5rem)] self-start print:hidden flex-col gap-10 overflow-x-hidden overflow-y-auto border-r border-rule px-7 py-8 max-lg:hidden scrollbar-block"
        )
        .children(
          h.nav.class("flex-1").attr("aria-label", "Docs").children(Pages(h, options.current)),
          Socials(h).class("xl:hidden")
        ),
      TopBar(h),
      h.header
        .class(
          "sticky top-0 z-5 grid h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-stretch gap-x-3 px-5",
          "border-b border-rule bg-paper/85 backdrop-blur-md lg:hidden print:hidden"
        )
        .children(
          h.div.class("flex items-center").children(Home(h)),
          SearchBox(h, { key: "docs-search-menu", props: { shortcut: false } }),
          h.details
            .class("group flex")
            .children(
              h.summary
                .class(
                  "-mr-5 flex h-full cursor-pointer list-none items-center px-5 font-mono text-small tracking-[0.08em] text-muted uppercase outline-none transition-colors hover:bg-fill hover:text-ink focus-visible:bg-fill focus-visible:text-ink [&::-webkit-details-marker]:hidden"
                )
                .children(
                  h.span.class("group-open:hidden").children("menu"),
                  h.span.class("hidden group-open:inline").children("close")
                ),
              h.nav
                .class(
                  "absolute inset-x-0 top-full grid max-h-[calc(100svh-3.5rem)] gap-8 overflow-y-auto border-b border-rule bg-paper px-5 pt-3 pb-6",
                  "motion-safe:group-open:animate-[menu-enter_220ms_cubic-bezier(0.2,0.8,0.2,1)]"
                )
                .attr("aria-label", "Docs")
                .children(Elsewhere(h, "docs-theme-menu"), Pages(h, options.current))
            )
        ),
      h.main
        .class(
          "flex min-w-0 flex-col px-[clamp(1.25rem,5vw,4.5rem)] lg:px-[clamp(4rem,5vw,4.5rem)] pt-10 max-sm:pt-8 lg:col-start-2 lg:row-start-2"
        )
        .id("main")
        .children(
          h.div.class("mx-auto w-full max-w-[42rem] flex-1").children(...options.content),
          Footer(h, { inDocs: true })
        ),
      Rail(h, options)
    )
