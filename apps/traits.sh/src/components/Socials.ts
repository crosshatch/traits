import * as Array from "effect/Array"
import type * as Html from "effect/ui/html/Html"

import { OutArrow } from "./OutArrow.ts"
import { links } from "./Start.ts"

// The project's community links, each leaving the site.
const sites = [
  {
    label: "GitHub",
    href: links.repo
  },
  {
    label: "Discord",
    href: links.discord
  },
  {
    label: "X",
    href: links.x
  }
] as const

/**
 * GitHub, Discord and X as words, in a row or `stacked` one above the next.
 * Chain `.class(...)` for placement.
 */
export const Socials = <M>(h: Html.H<M>, { stacked = false }: { readonly stacked?: boolean } = {}) =>
  h.nav
    .class("flex font-mono text-note", stacked ? "flex-col items-start gap-2" : "h-10 items-center gap-5")
    .attr("aria-label", "Community")
    .children(
      ...Array.map(sites, ({ href, label }) =>
        h.a
          .class("text-muted no-underline hover:text-ink")
          .key(label)
          .attrs({ href, target: "_blank", rel: "noopener noreferrer" })
          .children(label, OutArrow(h))
      )
    )
