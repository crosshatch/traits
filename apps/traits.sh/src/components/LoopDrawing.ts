import type * as Html from "effect/ui/html/Html"

import type { LifecycleStep } from "../domain/lifecycle/LifecycleStep.ts"

const during = (from: number, to: number) => ({ "--from": `${from}%`, "--to": `${to}%` })

const Bar = <M>(
  h: Html.H<M>,
  props: { readonly hatch: string; readonly x: number; readonly y: number; readonly width: number }
) =>
  h.rect.attrs({
    x: `${props.x}`,
    y: `${props.y}`,
    width: `${props.width}`,
    height: "9",
    rx: "1",
    fill: `url(#${props.hatch})`
  })

const Hatch = <M>(h: Html.H<M>, { id, color }: { readonly id: string; readonly color: string }) =>
  h.pattern
    .attrs({ id, width: "1.7", height: "1.7", patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" })
    .children(h.line.attrs({ x1: "0", y1: "0", x2: "0", y2: "1.7", stroke: color, "stroke-width": "1.05" }))

const ink = { stroke: "var(--color-ink)", "stroke-linecap": "round", "stroke-linejoin": "round" }
const tint = { ...ink, stroke: "var(--tint)" }

interface Hatches {
  readonly ink: string
  readonly tint: string
}

const drawings = {
  reflect: {
    transform: "translate(160 120) scale(.84) translate(-159 -120)",
    children: <M>(h: Html.H<M>, hatch: Hatches) => [
      h.path.attrs({ ...ink, d: "M176 40 V200", "stroke-width": "2.4", "stroke-dasharray": "1 9" }),
      h.g
        .class("draw-slide")
        .style({ ...during(20, 36), "--shift": "-18px" })
        .children(
          h.g
            .attr("opacity", ".5")
            .children(
              Bar(h, { hatch: hatch.ink, x: 52, y: 62, width: 70 }),
              Bar(h, { hatch: hatch.ink, x: 70, y: 94, width: 52 }),
              Bar(h, { hatch: hatch.ink, x: 46, y: 158, width: 76 })
            ),
          h.path.attrs({
            ...ink,
            d: "M132 66.5 h28 m-7 -6 l7 6 l-7 6 M132 98.5 h28 m-7 -6 l7 6 l-7 6 M132 162.5 h28 m-7 -6 l7 6 l-7 6",
            "stroke-width": "1.7",
            opacity: ".45"
          })
        ),
      h.g
        .class("draw-slide")
        .style({ ...during(34, 50), "--shift": "-14px" })
        .children(
          h.g
            .attr("opacity", ".26")
            .children(
              Bar(h, { hatch: hatch.ink, x: 196, y: 62, width: 70 }),
              Bar(h, { hatch: hatch.ink, x: 196, y: 94, width: 52 }),
              Bar(h, { hatch: hatch.ink, x: 196, y: 158, width: 76 })
            )
        ),
      Bar(h, { hatch: hatch.tint, x: 84, y: 126, width: 88 })
        .class("draw-slide")
        .style({ ...during(24, 46), "--shift": "-44px" })
    ]
  },
  propose: {
    transform: "translate(160 120) scale(.9) translate(-160 -112)",
    children: <M>(h: Html.H<M>, hatch: Hatches) => [
      Bar(h, { hatch: hatch.tint, x: 40, y: 116, width: 72 })
        .class("draw-slide")
        .style({ ...during(20, 32), "--shift": "-20px" }),
      h.path
        .class("draw-stroke")
        .style(during(30, 46))
        .attrs({ ...tint, d: "M122 120.5 C162 120.5 156 76.5 196 76.5", "stroke-width": "2", pathLength: "1" }),
      h.path
        .class("draw-fade")
        .style(during(44, 48))
        .attrs({ ...tint, d: "M189 70.5 l7 6 l-7 6", "stroke-width": "2" }),
      h.path
        .class("draw-fade")
        .style(during(30, 46))
        .attrs({
          ...ink,
          d: "M122 120.5 C162 120.5 156 165 196 165",
          "stroke-width": "2.2",
          "stroke-dasharray": "1 7",
          opacity: ".55"
        }),
      h.g
        .attr("opacity", ".5")
        .children(
          Bar(h, { hatch: hatch.ink, x: 210, y: 54, width: 70 }),
          Bar(h, { hatch: hatch.ink, x: 210, y: 90, width: 64 })
        ),
      Bar(h, { hatch: hatch.tint, x: 210, y: 72, width: 58 }).class("draw-fade").style(during(46, 54)),
      Bar(h, { hatch: hatch.ink, x: 210, y: 160.5, width: 58 })
        .class("draw-fade")
        .style(during(44, 52))
        .attr("opacity", ".24")
    ]
  },
  check: {
    transform: "translate(160 120) scale(.76) translate(-160 -120)",
    children: <M>(h: Html.H<M>, hatch: Hatches) => [
      h.g
        .attr("opacity", ".5")
        .children(
          Bar(h, { hatch: hatch.ink, x: 46, y: 68, width: 176 }),
          Bar(h, { hatch: hatch.ink, x: 46, y: 115.5, width: 52 }),
          Bar(h, { hatch: hatch.ink, x: 116, y: 115.5, width: 88 }),
          Bar(h, { hatch: hatch.ink, x: 222, y: 115.5, width: 44 }),
          Bar(h, { hatch: hatch.ink, x: 46, y: 163, width: 138 })
        ),
      Bar(h, { hatch: hatch.tint, x: 116, y: 115.5, width: 88 }).class("draw-fade").style(during(40, 54)),
      h.g
        .class("draw-slide")
        .style({ ...during(20, 46), "--shift": "-56px -40px" })
        .children(
          h.circle.attrs({ ...ink, cx: "160", cy: "120", r: "61", "stroke-width": "2.4" }),
          h.circle.attrs({ ...ink, cx: "160", cy: "120", r: "55", "stroke-width": ".8", opacity: ".65" }),
          h.path.attrs({ ...ink, d: "M204.5 164.5 L233 193", "stroke-width": "5.5" })
        )
    ]
  },
  fix: {
    transform: "translate(160 120) scale(.95) translate(-140 -118.5)",
    children: <M>(h: Html.H<M>, hatch: Hatches) => [
      h.g
        .attr("opacity", ".5")
        .children(
          Bar(h, { hatch: hatch.ink, x: 64, y: 62, width: 150 }),
          Bar(h, { hatch: hatch.ink, x: 64, y: 166, width: 104 })
        ),
      Bar(h, { hatch: hatch.ink, x: 84, y: 98, width: 118 }).attr("opacity", ".28"),
      h.path
        .class("draw-stroke")
        .style(during(22, 38))
        .attrs({ ...ink, d: "M76 102.5 H210", "stroke-width": "1.8", opacity: ".7", pathLength: "1" }),
      Bar(h, { hatch: hatch.tint, x: 84, y: 130, width: 132 })
        .class("draw-slide")
        .style({ ...during(36, 52), "--shift": "-28px" })
    ]
  },
  revise: {
    transform: "translate(160 120) scale(.9) translate(-160 -120.5)",
    children: <M>(h: Html.H<M>, hatch: Hatches) => [
      h.g
        .attr("opacity", ".32")
        .children(
          Bar(h, { hatch: hatch.ink, x: 56, y: 56, width: 84 }),
          Bar(h, { hatch: hatch.ink, x: 180, y: 56, width: 84 })
        ),
      h.path
        .class("draw-stroke")
        .style(during(20, 34))
        .attrs({
          ...ink,
          d: "M98 72 C98 96 160 88 160 110",
          "stroke-width": "1.9",
          opacity: ".45",
          pathLength: "1"
        }),
      h.path
        .class("draw-stroke")
        .style(during(20, 34))
        .attrs({
          ...ink,
          d: "M222 72 C222 96 160 88 160 110",
          "stroke-width": "1.9",
          opacity: ".45",
          pathLength: "1"
        }),
      Bar(h, { hatch: hatch.ink, x: 100, y: 116, width: 120 })
        .class("draw-fade")
        .style(during(32, 40))
        .attr("opacity", ".5"),
      h.path
        .class("draw-stroke")
        .style(during(38, 50))
        .attrs({
          ...ink,
          d: "M160 131 C160 154 228 148 228 170",
          "stroke-width": "1.9",
          opacity: ".45",
          pathLength: "1"
        }),
      h.path
        .class("draw-stroke")
        .style(during(38, 50))
        .attrs({ ...tint, d: "M160 131 C160 154 92 148 92 170", "stroke-width": "2", pathLength: "1" }),
      Bar(h, { hatch: hatch.tint, x: 56, y: 176, width: 72 }).class("draw-fade").style(during(48, 56)),
      Bar(h, { hatch: hatch.ink, x: 192, y: 176, width: 72 })
        .class("draw-fade")
        .style(during(48, 56))
        .attr("opacity", ".5")
    ]
  }
}

/** A step's line drawing, which assembles itself as it scrolls into view. */
export const LoopDrawing = <M>(h: Html.H<M>, { name, description }: LifecycleStep["illustration"]) => {
  const hatch = { ink: `${name}-ink`, tint: `${name}-tint` }
  return h.svg
    .class("loop-drawing block aspect-[4/3] w-full overflow-visible")
    .attrs({ viewBox: "0 0 320 240", fill: "none", role: "img", "aria-label": description })
    .children(
      h.defs.children(
        Hatch(h, { id: hatch.ink, color: "var(--color-ink)" }),
        Hatch(h, { id: hatch.tint, color: "var(--tint)" })
      ),
      h.g.attr("transform", drawings[name].transform).children(...drawings[name].children(h, hatch))
    )
}
