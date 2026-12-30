import * as S from "effect/Schema"
import * as Head from "effect/ui/Head"
import * as Html from "effect/ui/html/Html"

import { Mark } from "../components/Mark.ts"
import { SiteRoute } from "../routes.ts"

export const NotFoundView = <M>(h: Html.H<M>) =>
  h.div
    .class("grid justify-items-center py-24 text-center max-sm:py-16")
    .children(
      h.p
        .class("m-0 text-[clamp(7rem,22vw,13rem)] leading-[0.85] font-medium tracking-[-0.07em] text-fill-strong")
        .attr("aria-hidden", "true")
        .children("404"),
      h.h1
        .class(
          "mt-6 mb-0 font-serif text-[clamp(2rem,4vw,2.75rem)] leading-[1.1] font-normal tracking-[-0.02em] italic"
        )
        .children("Nothing here yet."),
      h.p.class("mt-3 mb-10 text-lead text-muted").children("There's no page at this address."),
      h.div
        .class("flex items-center gap-3")
        .children(
          h.a
            .class(
              "bg-ink px-3 py-[0.5rem] font-mono text-small tracking-[0.1em] text-paper uppercase no-underline transition-colors hover:bg-accent hover:text-paper"
            )
            .attr("href", SiteRoute.DocsIndex.href())
            .children("Read the docs"),
          h.a
            .class(
              "bg-fill px-3 py-[0.5rem] font-mono text-small tracking-[0.1em] text-muted uppercase no-underline transition-colors hover:bg-fill-strong hover:text-ink"
            )
            .attr("href", SiteRoute.Landing.href())
            .children("Home")
        )
    )

export const NotFound = Html.component({
  name: "NotFound",
  model: S.Struct({}),
  message: S.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  head: () => [Head.title("Page not found")],
  view: (h) =>
    h.main
      .class("relative grid min-h-svh place-items-center px-5")
      .children(
        h.a
          .class("absolute top-8 left-8 grid size-10 place-items-center max-sm:top-3 max-sm:left-3")
          .attrs({ href: SiteRoute.Landing.href(), "aria-label": "Traits home" })
          .children(Mark(h, "size-7")),
        NotFoundView(h)
      )
})
