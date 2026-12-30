import type * as Html from "effect/ui/html/Html"

/** A drawn magnifier, sized by its caller, in the current text colour. */
export const SearchIcon = <M>(h: Html.H<M>, size: string) =>
  h.svg
    .class("shrink-0", size)
    .attrs({
      viewBox: "0 0 14 14",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.25",
      "aria-hidden": "true"
    })
    .children(
      h.circle.attrs({ cx: "6", cy: "6", r: "4.5", "vector-effect": "non-scaling-stroke" }),
      h.path.attrs({ d: "M9.2 9.2 13 13", "stroke-linecap": "butt", "vector-effect": "non-scaling-stroke" })
    )
