import type { Html } from "effect/ui/html"

/**
 * The arrow after a link that leaves the site. A drawn arrow, not the "↗"
 * glyph: the glyph's size and weight change with every face, while this
 * one's box is 0.72em square, its ink is as tall as a lowercase x, and it
 * stands on the baseline beside serif and mono alike.
 */
export const OutArrow = <M>(h: Html.H<M>) =>
  h.svg
    .class("relative top-[0.1em] ml-[0.18em] inline-block size-[0.72em] shrink-0 overflow-visible")
    .attrs({ viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" })
    .children(
      h.path.attrs({
        d: "M2.5 9.5 9.5 2.5M3.75 2.5H9.5V8.25",
        stroke: "currentColor",
        "stroke-width": "1.3",
        "stroke-linecap": "square"
      })
    )
