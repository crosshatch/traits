import { pipe } from "effect/Function"
import * as String from "effect/String"
import type * as Html from "effect/ui/html/Html"

import { chapterTitle, eyebrow } from "./Classes.ts"
import { OutArrow } from "./OutArrow.ts"

/**
 * A chapter of the field guide, in the landing's one column: its number, its
 * title and its lead beneath, which may end in a link out of the site, then
 * whatever is chained with `.children(...)`. The `chapter` class lets a
 * surrounding band adjust its spacing.
 */
export const Chapter = <M>(
  h: Html.H<M>,
  options: {
    readonly id: string
    readonly number: number
    readonly title: string
    readonly lead: string
    readonly tint: string
    readonly link?: {
      readonly label: string
      readonly href: string
    }
  }
) =>
  h.section
    .class(
      "chapter relative z-1 mx-auto w-[min(1100px,calc(100%-4rem))] max-sm:w-[calc(100%-2.5rem)]",
      "py-[clamp(5rem,9vw,8rem)]"
    )
    .id(options.id)
    .style({ "--chapter-tint": options.tint })
    .attr("aria-labelledby", `${options.id}-title`)
    .children(
      h.div
        .class("chapter-heading mb-[clamp(3rem,6vw,5rem)]")
        .children(
          h.div.children(
            h.p
              .class(eyebrow, "m-0 mb-4 text-note text-(--chapter-tint)")
              .children(pipe(`${options.number}`, String.padStart(2, "0"))),
            h.h2.class(chapterTitle, "title-sweep m-0 text-balance").id(`${options.id}-title`).children(options.title)
          ),
          h.p
            .class(
              "mt-6 mb-0 max-w-[40rem] text-[1.35rem] leading-[1.55] tracking-[-0.015em] text-pretty text-muted max-sm:text-[1.15rem]"
            )
            .children(
              options.lead,
              options.link && " ",
              options.link &&
                h.a
                  .class("whitespace-nowrap text-accent no-underline hover:underline")
                  .attrs({ href: options.link.href, target: "_blank", rel: "noopener noreferrer" })
                  .children(options.link.label, OutArrow(h))
            )
        )
    )
