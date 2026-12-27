import { Array } from "effect"
import type { Html } from "effect/ui/html"

import { type LifecycleStep, steps } from "../domain/lifecycle/LifecycleStep.ts"
import { subhead } from "./Classes.ts"

// An engraving in two masked layers, so its ink follows the theme and its accent the step's tint.
const Illustration = <M>(h: Html.H<M>, { name, description }: LifecycleStep["illustration"]) =>
  h.figure
    .class("relative m-0 aspect-[4/3] w-full")
    .attrs({ role: "img", "aria-label": description })
    .children(
      ...Array.map(["ink", "accent"] as const, (layer) =>
        h.span
          .class("absolute inset-0", layer === "ink" ? "bg-ink" : "bg-(--tint)")
          .key(layer)
          .style({ mask: `url(/loop/${name}-${layer}.webp) center / contain no-repeat` })
      )
    )

/**
 * The loop, one step per row: its words, then its drawing to their right on
 * wide screens and beneath them on narrow ones.
 */
export const LoopSteps = <M>(h: Html.H<M>) =>
  h.ol
    .class("m-0 list-none p-0")
    .attr("aria-label", "The trait lifecycle")
    .children(
      ...Array.map(steps, (step, index) =>
        h.li
          .class(
            "loop-step relative isolate grid items-center gap-10 border-t border-rule py-16 first:border-t-0 first:pt-4 max-lg:gap-6 max-lg:py-12 max-lg:first:pt-4",
            "lg:grid-cols-2 lg:gap-x-24"
          )
          .key(step.title)
          .style({ "--tint": step.tint })
          .children(
            h.div.class("max-lg:text-center").children(
              h.p.class("m-0 mb-5 flex items-baseline gap-4 max-lg:justify-center").children(
                h.span
                  .class("font-serif text-[1.8rem] leading-none text-(--tint) italic max-sm:text-[1.6rem]")
                  .attr("aria-hidden", "true")
                  .children(`${Array.getUnsafe(["i", "ii", "iii", "iv", "v"], index)}.`),
                h.span.class("font-mono text-note tracking-[0.1em] text-muted uppercase").children(step.title)
              ),
              h.h3.class(subhead, "mt-0 mb-4 text-[2.1rem] max-sm:text-[1.6rem]").children(step.heading),
              h.p
                .class("m-0 max-w-[32rem] text-[1.15rem] leading-[1.65] text-muted max-lg:mx-auto max-lg:text-balance")
                .children(step.description)
            ),
            h.div
              .class("relative isolate w-full max-w-[30rem] justify-self-center max-lg:max-w-[19rem]")
              .children(
                h.span
                  .class(
                    "absolute -inset-[22%] -z-1",
                    "bg-[radial-gradient(closest-side,light-dark(color-mix(in_srgb,var(--tint)_16%,transparent),color-mix(in_srgb,var(--tint)_6%,transparent)),transparent)]"
                  )
                  .attr("aria-hidden", "true"),
                Illustration(h, step.illustration)
              )
          )
      )
    )
