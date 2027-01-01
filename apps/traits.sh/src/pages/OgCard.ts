import type * as Html from "effect/ui/html/Html"

import { Wordmark } from "../components/Mark.ts"
import { tagline } from "../head.ts"

/**
 * The social card, at the size social sites show it. `pnpm tasks og-card`
 * screenshots this page into public/, and only the dev server serves it.
 */
export const OgCard = <M>(h: Html.H<M>) =>
  h.section
    .class(
      "hero og-card relative isolate grid h-[630px] w-[1200px] place-items-center scheme-light bg-paper pb-[52px] text-center"
    )
    .children(
      h.div.class("hero-hatch").attr("aria-hidden", "true"),
      h.div.children(
        h.h1
          .class(
            "mt-0 mb-[26px] font-wordmark text-[190px] leading-none font-normal tracking-(--tracking) [--tracking:0.04em]"
          )
          .attr("aria-label", "Traits")
          .children(...Wordmark(h)),
        h.p
          .class("m-0 font-serif text-[68px] leading-[1.05] tracking-[-0.025em] text-ink italic")
          .children(`${tagline}.`)
      ),
      h.p
        .class(
          "absolute inset-x-0 bottom-[42px] m-0 font-mono text-[34px] leading-[42px] tracking-[0.14em] text-muted uppercase"
        )
        .children("traits.sh")
    )
