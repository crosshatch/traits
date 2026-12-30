import type * as Html from "effect/ui/html/Html"

/**
 * The Traits finch, perched on whatever positioned element holds it: it stands
 * on that element's top edge, facing right. Chain `.class(...)` to place it
 * along the edge.
 */
export const Finch = <M>(h: Html.H<M>) =>
  h.span
    .class("finch pointer-events-none absolute bottom-[calc(100%-0.14rem)] block size-8 text-ink")
    .attr("aria-hidden", "true")
    .children(
      h.span.class("finch-lift block size-full").children(
        h.svg
          .class("finch-idle block size-full overflow-visible")
          .attrs({ viewBox: "0 0 360 360", fill: "none" })
          .children(
            h.g
              .attrs({
                stroke: "currentColor",
                "stroke-width": "12",
                "stroke-linecap": "round",
                "stroke-linejoin": "round"
              })
              .children(
                h.g
                  .class("finch-feet")
                  .children(
                    h.path.attr("d", "M144 296 L138 323 M116 332 Q138 318 161 332"),
                    h.path.attr("d", "M224 296 L233 323 M211 332 Q233 318 255 332")
                  ),
                h.path.attr(
                  "d",
                  "M278 49 C255 34 228 26 206 26 C130 26 68 84 53 172 Q40 179 18 182 C34 223 77 265 124 285 C164 304 212 308 254 280 C303 248 331 195 312 126"
                ),
                h.path.attr(
                  "d",
                  "M278 49 C302 63 326 89 340 107 Q343 110 337 114 Q325 121 312 126 C298 133 282 135 272 135 C260 135 254 126 255 106 C255 83 267 62 278 49"
                ),
                h.path.class("finch-wing").attr("d", "M80 218 C126 244 192 210 196 148")
              ),
            h.circle.class("finch-eye").attrs({ cx: "219", cy: "74", r: "13", fill: "currentColor" })
          )
      )
    )
