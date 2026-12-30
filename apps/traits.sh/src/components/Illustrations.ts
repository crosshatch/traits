import type * as Html from "effect/ui/html/Html"

// Ornaments that aren't on the page yet, kept for the design system.

const stroke = {
  viewBox: "0 0 64 64",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const

const tones = { good: "text-pass", neutral: "text-accent", warning: "text-fail" }

const Verdict = <M>(h: Html.H<M>, tone: keyof typeof tones) =>
  h.svg.class("block size-16 transition-transform duration-220", tones[tone]).attrs(stroke)

export const LaurelSeal = <M>(h: Html.H<M>) =>
  Verdict(h, "good").children(
    h.path.attr("d", "M29 51C9 41 9 20 21 11M35 51c20-10 20-31 8-40"),
    h.path.attrs({
      d: "M18 18c-8-1-10-7-9-12 8 1 11 5 9 12Zm-5 12c-8-3-9-9-7-14 8 3 10 8 7 14Zm4 12c-9 0-13-4-13-10 9 0 13 4 13 10Zm8 8c-9 3-14 0-16-5 8-3 14-1 16 5M46 18c8-1 10-7 9-12-8 1-11 5-9 12Zm5 12c8-3 9-9 7-14-8 3-10 8-7 14Zm-4 12c9 0 13-4 13-10-9 0-13 4-13 10Zm-8 8c9 3 14 0 16-5-8-3-14-1-16 5",
      fill: "currentColor",
      "fill-opacity": ".12"
    }),
    h.path.attr("d", "m32 15 12 7v17l-12 7-12-7V22Zm-6 16 4 4 9-10M24 55h16m-8-3v7")
  )

export const DriftingLeaf = <M>(h: Html.H<M>) =>
  Verdict(h, "neutral").children(
    h.path.attrs({ d: "M34 17C19 15 9 25 10 43c18 3 29-9 24-26Z", fill: "currentColor", "fill-opacity": ".12" }),
    h.path.attr(
      "d",
      "M7 48 34 17M15 38l-1-11m7 4 0-10m-6 17 11 1m-5-8 11 0M39 28c15-1 16 14 4 17s-12-7-6-9 9 5 4 6M13 53c17 5 25-1 36-1m-4 7 5-1"
    ),
    h.path.attrs({ d: "m46 9 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z", "stroke-width": ".8" })
  )

export const BrokenQuill = <M>(h: Html.H<M>) =>
  Verdict(h, "warning").children(
    h.path.attrs({
      d: "M28 31c-3-16 7-24 26-27-1 17-8 27-22 29l3-6-7 4Z",
      fill: "currentColor",
      "fill-opacity": ".12"
    }),
    h.path.attr(
      "d",
      "M54 4 32 27m6-7 0-8m0 8 10-1m-5-4 0-7M26 36l-6 2-6 13 12-7 3-7-3-1ZM14 51l10-11M25 29l-7-2m17 11 6 6M15 20l-3-4M7 57h50m-44-4 8 4m23-4 7 4"
    ),
    h.path.attrs({ d: "m24 31 4 2-5 3 5 2", "stroke-width": ".8" })
  )

export const MistLantern = <M>(h: Html.H<M>) =>
  Verdict(h, "neutral").children(
    h.path.attr(
      "d",
      "M26 14v-3a6 6 0 0 1 12 0v3M20 22l6-8h12l6 8-4 27H24ZM20 22h24M25 49l-4 5h22l-4-5M26 24v18m12-18v18"
    ),
    h.path.attrs({
      d: "M32 27c-1 6-5 7-5 11a5 5 0 0 0 10 0c0-4-3-6-5-11Z",
      fill: "currentColor",
      "fill-opacity": ".18"
    }),
    h.path.attrs({
      d: "M5 43c8-4 14 4 24 0m6 3c9-4 15 4 24 0M10 59h18m8 0h16M9 17l3 1m38 8 4-2",
      "stroke-width": ".8"
    }),
    h.path.attr("d", "m50 7 1 4 4 1-4 1-1 4-1-4-4-1 4-1Z")
  )

export const Flourish = <M>(h: Html.H<M>) =>
  h.svg
    .class("mx-auto my-8 block h-6 w-[150px] text-muted")
    .attrs({ viewBox: "0 0 240 32", "aria-hidden": "true" })
    .children(
      h.path.attrs({
        d: "M10 16h74m72 0h74M101 16c-14-18-24-7-10 0-14 7-4 18 10 0Zm38 0c14-18 24-7 10 0 14 7 4 18-10 0Z",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1"
      }),
      h.path.attrs({ d: "m120 5 11 11-11 11-11-11Z", fill: "none", stroke: "currentColor" }),
      h.circle.attrs({ cx: "120", cy: "16", r: "3", fill: "currentColor" })
    )
