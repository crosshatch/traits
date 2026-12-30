import * as Array from "effect/Array"
import * as String from "effect/String"
import type * as Html from "effect/ui/html/Html"

import { type LifecycleStep, steps } from "../domain/lifecycle/LifecycleStep.ts"
import { subhead } from "./Classes.ts"
import { LoopDrawing } from "./LoopDrawing.ts"

const numerals = ["i", "ii", "iii", "iv", "v"]

const stepId = (step: LifecycleStep) => `step-${String.toLowerCase(step.title)}`

/**
 * The loop at a glance: its five steps on one line, each linked to its row,
 * ending where it turns back. Hidden on screens too narrow for the step names.
 */
export const LoopTrack = <M>(h: Html.H<M>) =>
  h.nav
    .class("mb-[clamp(3rem,6vw,4rem)] flex items-center gap-[clamp(0.5rem,1.5vw,1rem)] max-md:hidden")
    .attr("aria-label", "Steps of the loop")
    .children(
      ...Array.flatMap(steps, (step, index) => [
        h.a
          .class(
            "group flex shrink-0 items-baseline gap-[0.6rem] no-underline",
            "font-mono text-small tracking-[0.1em] text-muted uppercase transition-colors hover:text-ink"
          )
          .key(step.title)
          .style({ "--tint": step.tint })
          .attr("href", `#${stepId(step)}`)
          .children(
            h.span
              .class("font-serif text-[1.25rem] leading-none tracking-normal text-(--tint) normal-case italic")
              .attr("aria-hidden", "true")
              .children(`${Array.getUnsafe(numerals, index)}.`),
            h.span.children(step.title)
          ),
        h.span.class("h-px min-w-3 flex-1 bg-rule").key(`${step.title}-rule`).attr("aria-hidden", "true")
      ]),
      h.svg
        .class("h-[0.625rem] w-5 shrink-0 overflow-visible text-faint")
        .attrs({ viewBox: "0 0 24 12", fill: "none", "aria-hidden": "true" })
        .children(
          h.path.attrs({
            d: "M12 6C10 3.2 8.2 1.5 6 1.5A4.5 4.5 0 0 0 6 10.5C8.2 10.5 10 8.8 12 6C14 3.2 15.8 1.5 18 1.5A4.5 4.5 0 0 1 18 10.5C15.8 10.5 14 8.8 12 6Z",
            stroke: "currentColor",
            "stroke-width": "1.3"
          })
        )
    )

/**
 * The loop, one step per row: its words, then its drawing to their right, or
 * beneath them on screens too narrow for the track.
 */
export const LoopSteps = <M>(h: Html.H<M>) =>
  h.ol
    .class("m-0 list-none p-0")
    .attr("aria-label", "The trait lifecycle")
    .children(
      ...Array.map(steps, (step, index) =>
        h.li
          .class(
            "loop-step relative isolate grid items-center gap-8 border-t border-rule py-[clamp(3rem,6vw,4rem)]",
            "first:border-t-0 first:pt-0 md:grid-cols-2 md:gap-x-[clamp(2rem,6vw,6rem)]"
          )
          .key(step.title)
          .id(stepId(step))
          .style({ "--tint": step.tint })
          .children(
            h.div.children(
              h.p.class("m-0 mb-5 flex items-baseline gap-4").children(
                h.span
                  .class("font-serif text-[1.8rem] leading-none text-(--tint) italic")
                  .attr("aria-hidden", "true")
                  .children(`${Array.getUnsafe(numerals, index)}.`),
                h.span.class("font-mono text-note tracking-[0.1em] text-muted uppercase").children(step.title)
              ),
              h.h3
                .class(subhead, "mt-0 mb-4 text-[clamp(1.6rem,1.2rem+1.6vw,2.1rem)] text-balance")
                .children(step.heading),
              h.p
                .class("m-0 max-w-[32rem] text-[1.15rem] leading-[1.65] text-pretty text-muted")
                .children(step.description)
            ),
            h.div
              .class("relative isolate w-full max-w-[30rem] justify-self-center max-md:max-w-[24rem]")
              .children(
                h.span
                  .class(
                    "absolute -inset-[22%] -z-1",
                    "bg-[radial-gradient(closest-side,light-dark(color-mix(in_srgb,var(--tint)_16%,transparent),color-mix(in_srgb,var(--tint)_6%,transparent)),transparent)]"
                  )
                  .attr("aria-hidden", "true"),
                LoopDrawing(h, step.illustration)
              )
          )
      )
    )
