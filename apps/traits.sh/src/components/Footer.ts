import * as Array from "effect/Array"
import * as DateTime from "effect/DateTime"
import type * as Html from "effect/ui/html/Html"

import { SiteRoute } from "../routes.ts"
import { links } from "./Start.ts"

const newTab = { target: "_blank", rel: "noopener noreferrer" }

// The colophon's links, in the order they're read after the mark.
const colophon = [
  { label: "docs", attrs: { href: SiteRoute.DocsIndex.href() } },
  { label: "github", attrs: { href: links.repo, ...newTab } },
  { label: "discord", attrs: { href: links.discord, ...newTab } },
  { label: "x", attrs: { href: links.x, ...newTab } },
  // A file, not a page. Without `external`, the Router follows the link and
  // shows NotFound.
  { label: "llms.txt", attrs: { href: "/llms.txt", rel: "external" } }
] as const

/**
 * The foot of every page: one quiet row of the mark and links, with the
 * copyright opposite. Docs pages leave out the link to the docs.
 */
export const Footer = <M>(h: Html.H<M>, props: { readonly inDocs: boolean }) =>
  h.footer
    .class(
      "relative z-1 px-8 print:hidden pt-[clamp(2.5rem,5vw,3.5rem)] pb-[calc(clamp(2.5rem,5vw,3.5rem)+env(safe-area-inset-bottom,0px))] max-sm:px-5"
    )
    .children(
      h.div
        .class(
          "mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-8 gap-y-3 font-mono text-note text-muted max-sm:flex-col max-sm:justify-center max-sm:gap-y-5 max-sm:text-center"
        )
        .children(
          h.div.class("flex flex-wrap items-center gap-x-6 gap-y-2 max-sm:justify-center").children(
            h.a
              .class("group leading-0 no-underline max-sm:flex max-sm:basis-full max-sm:justify-center max-sm:mb-3")
              .attrs({ href: SiteRoute.Landing.href(), "aria-label": "Traits home" })
              .children(
                h.span
                  .class(
                    "block size-5 bg-muted transition-colors duration-150 group-hover:bg-ink",
                    "[mask:url(/traits-mark.svg)_center/contain_no-repeat]"
                  )
                  .attr("aria-hidden", "true")
              ),
            ...Array.map(
              Array.filter(colophon, (entry) => !(props.inDocs && entry.label === "docs")),
              ({ label, attrs }) =>
                h.a
                  .key(label)
                  .class("text-muted no-underline transition-colors duration-150 hover:text-ink focus-visible:text-ink")
                  .attrs(attrs)
                  .children(label)
            )
          ),
          h.p
            .class("m-0")
            .children(
              `© ${DateTime.nowUnsafe().pipe(DateTime.setZone(DateTime.zoneMakeLocal()), DateTime.getPart("year"))} Crosshatch Labs Inc.`
            )
        )
    )
