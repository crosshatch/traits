import type * as Html from "effect/ui/html/Html"
import type * as View from "effect/ui/View"

import { Socials } from "./Socials.ts"

/**
 * The site's header, on the landing page and every docs page: the page's own
 * content at the start, if any, then anything the page adds at the end before the
 * community links. Chain `.class(...)` for placement. Phones put the
 * community links elsewhere.
 */
export const Header = <M, R = never>(
  h: Html.H<M>,
  { start, end = [] }: { readonly start?: View.Content<M, R>; readonly end?: ReadonlyArray<View.Content<M, R> | false> }
) =>
  h.header
    .class("flex h-14 items-center justify-between gap-6")
    .children(
      start ?? false,
      h.div.class("ml-auto flex shrink-0 items-center gap-6").children(...end, Socials(h).class("max-sm:hidden"))
    )
