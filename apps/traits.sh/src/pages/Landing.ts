import * as S from "effect/Schema"
import * as Head from "effect/ui/Head"
import * as Html from "effect/ui/html/Html"
import * as HtmlHead from "effect/ui/html/HtmlHead"

import { Anywhere } from "../components/Anywhere.ts"
import { Chapter } from "../components/Chapter.ts"
import { stamp } from "../components/Classes.ts"
import { Finch } from "../components/Finch.ts"
import { Header } from "../components/Header.ts"
import { LoopSteps, LoopTrack } from "../components/LoopSteps.ts"
import { Mark, MarkLetter } from "../components/Mark.ts"
import { Socials } from "../components/Socials.ts"
import { DocsLink, Start } from "../components/Start.ts"
import { ThemeToggle } from "../components/ThemeToggle.ts"
import { TraitAnatomy } from "../components/TraitAnatomy.ts"
import { SiteRoute } from "../routes.ts"

export const Landing = Html.component({
  name: "Landing",
  model: S.Struct({}),
  message: S.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  head: () => [
    Head.title("Traits"),
    HtmlHead.meta({
      name: "description",
      content:
        "Fix the pattern, not the instance. Traits turns your feedback into traits your agent keeps, checks every change against, and sharpens as it goes."
    })
  ],
  view: (h) =>
    h.div.class("landing").children(
      h.a
        .class("absolute -top-24 left-4 z-10 bg-ink p-4 text-paper underline focus:top-4")
        .attr("href", "#guide")
        .children("Skip to the field guide"),
      h.div
        .class("relative z-1 grid")
        .id("top")
        .children(
          h.section
            .class(
              "hero relative isolate grid min-h-[min(100svh,62rem)] border-b border-rule grid-cols-[minmax(0,1fr)] items-center px-6 pt-[clamp(5.5rem,calc(20svh-4.5rem),10rem)] pb-[clamp(2.5rem,calc(16svh-3.4rem),9rem)] text-center",
              "max-sm:px-4 max-sm:py-14"
            )
            .attr("aria-labelledby", "hero-title")
            .children(
              h.div.class("hero-hatch").attr("aria-hidden", "true"),
              // The header across the top of the frame. Phones put the links
              // and theme in a row under the docs link.
              Header(h, {
                start: h.a
                  .class("grid size-10 place-items-center max-sm:hidden")
                  .attrs({ href: SiteRoute.Landing.href(), "aria-label": "Traits home" })
                  .children(Mark(h, "size-7")),
                end: [h.div.class("max-sm:hidden").children(ThemeToggle(h, { key: "hero-theme" }))]
              }).class("absolute inset-x-8 top-6 max-sm:inset-x-3 max-sm:top-1"),
              h.div
                .class(
                  "hero-intro lg:flow-root lg:w-full",
                  "max-sm:flex max-sm:w-full max-sm:flex-col max-sm:items-center max-sm:gap-[clamp(0.65rem,1.8svh,1.15rem)] max-sm:*:m-0"
                )
                .children(
                  h.p
                    .class("mt-0 mb-[clamp(0.5rem,calc(5svh-1.3rem),1.5rem)] max-sm:mb-0")
                    .children(
                      h.span
                        .class(stamp, "relative inline-block")
                        .attr("title", "The trait format and the CLI may change between releases.")
                        .children("Beta", Finch(h).class("left-[44%]"))
                    ),
                  h.h1
                    .class(
                      "mt-0 mb-[clamp(0.5rem,1.8svh,1rem)] font-wordmark text-[clamp(3.5rem,11vw,9rem)] leading-none font-normal tracking-(--tracking) [--tracking:0.04em]",
                      "max-sm:text-[clamp(3.2rem,15vw,5rem)]"
                    )
                    .attrs({ id: "hero-title", "aria-label": "Traits" })
                    .children(
                      MarkLetter(h, { tracking: "mr-(--tracking)", engraved: true }),
                      h.span.class("hatched").children("raits")
                    ),
                  h.p
                    .class(
                      "mx-auto mt-0 mb-[clamp(0.75rem,calc(6svh-1.4rem),2rem)] max-w-[850px] text-[clamp(1.4rem,2.6vw,2rem)] leading-[1.4] max-sm:text-[clamp(1.3rem,4.8vw,1.7rem)]"
                    )
                    .children(
                      h.em
                        .class(
                          "mt-[0.4rem] block font-serif text-balance text-[clamp(2rem,min(5vw,calc(10svh-1.9rem)),3.75rem)] leading-[1.05] tracking-[-0.025em] text-ink max-sm:mt-0 max-sm:text-[clamp(2rem,9vw,2.6rem)]"
                        )
                        .children("Fix the pattern, not the instance.")
                    ),
                  h.p
                    .class(
                      "mx-auto my-0 max-w-[48rem] text-balance text-[1.3rem] leading-[clamp(2rem,4.4svh,2.4rem)] tracking-[-0.015em] max-sm:w-full max-sm:text-[1.1rem] max-sm:leading-[1.85] max-sm:text-pretty"
                    )
                    .children(
                      "Your feedback becomes ",
                      h.a.class(stamp).attr("href", "#anatomy").children("traits"),
                      ", preferences your agent keeps in plain files. It proposes each one and you approve it. Then ",
                      h.a.class(stamp).attr("href", "#lifecycle").children("every change"),
                      " is checked against them, and each trait sharpens as it goes, in ",
                      h.a.class(stamp).attr("href", "#anywhere").children("any coding agent"),
                      " that speaks MCP."
                    ),
                  h.div.class("mt-[clamp(1rem,calc(10svh-2.6rem),3rem)] max-sm:mt-6"),
                  Start(h, { key: "hero-start" }),
                  h.div
                    .class("mt-[clamp(1rem,calc(10svh-2.85rem),2.75rem)] flex justify-center max-sm:pt-3")
                    .children(DocsLink(h)),
                  h.div
                    .class("hidden items-center justify-center gap-6 max-sm:flex")
                    .children(Socials(h), ThemeToggle(h, { key: "hero-theme-phone" }))
                )
            )
        ),
      h.main
        .class("overflow-x-clip")
        .id("guide")
        .children(
          TraitAnatomy(h),
          h.div.class("overflow-x-clip bg-fill [&_.chapter]:pb-0").children(
            h.div.class("[--color-fill:var(--color-paper)]").children(
              Chapter(h, {
                id: "lifecycle",
                number: 2,
                title: "The loop",
                tint: "light-dark(#3f6f6a, #8cc2bb)",
                lead: "Five steps. Your agent runs them all, and asks you only when a trait is kept or changed."
              })
                .class("chapter-field")
                .children(LoopTrack(h), LoopSteps(h))
            )
          ),
          Anywhere(h)
        )
    )
})
