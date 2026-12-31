import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as S from "effect/Schema"
import * as String from "effect/String"
import * as Command from "effect/ui/Command"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"

import { CopyStatus, CopyText } from "../clipboard/commands/CopyText.ts"
import { SiteRoute } from "../routes.ts"

export const links = {
  repo: "https://github.com/crosshatch/traits",
  discord: "https://discord.gg/CSXCRUKjh9",
  x: "https://x.com/CrosshatchDev",
  docs: SiteRoute.Doc.href({ params: { slug: "install" } })
}

/** Where a doc's Markdown lives on GitHub, for editing. */
export const docSource = (slug: string) =>
  `https://github.com/crosshatch/traits/edit/main/packages/traits/docs/${slug}.md`

const lines = ["Set up or upgrade Traits here", "with https://traits.sh/SETUP.md."]

const StartMessage = UiSchema.TaggedEnum({
  MovedPointer: { x: S.Finite, y: S.Finite },
  LeftPointer: {},
  ClickedCopy: {},
  ChangedStatus: { status: CopyStatus }
})

const Address = <M>(h: Html.H<M>, url: string) => h.span.class("text-accent").children(url)

const hint = (status: CopyStatus) =>
  Match.value(status).pipe(
    Match.when("Copied", () => "copied"),
    Match.when("Copy unavailable", () => "can’t copy"),
    Match.when("Idle", () => "copy"),
    Match.exhaustive
  )

/** The hero's way in: the setup prompt for a coding agent, copied on a press. */
export const Start = Html.component({
  name: "Start",
  model: S.Struct({ status: CopyStatus, lit: S.Boolean, x: S.Finite, y: S.Finite }),
  message: StartMessage
}).make({
  init: () => ({ status: "Idle" as const, lit: false, x: 0, y: 0 }),
  update: {
    MovedPointer: ($, { x, y }) => $.evolve({ lit: true, x, y }),
    LeftPointer: ($) => $.evolve({ lit: false }),
    ClickedCopy: ($) =>
      $.run(
        CopyText.make({ text: Array.join(lines, " ") }).pipe(
          Command.map((status) => StartMessage.ChangedStatus({ status }))
        )
      ),
    ChangedStatus: ($, { status }) => $.evolve({ status })
  },
  view: (h, { lit, status, x, y }) =>
    h.div
      .class("copy-spot group @container mx-auto w-full max-w-[calc(63ch+2.5rem)] text-left font-mono text-[0.95rem]")
      .style({
        "--copy-tint": status === "Copied" ? "var(--color-pass)" : "var(--color-accent)",
        "--copy-x": `${x}px`,
        "--copy-y": `${y}px`
      })
      .attr("data-lit", `${lit}`)
      .on("pointermove", ({ pointerType, x, y }) =>
        pointerType === "touch" ? undefined : StartMessage.MovedPointer({ x, y })
      )
      .on("pointerleave", StartMessage.LeftPointer())
      .children(
        h.div.class("overflow-hidden bg-fill").children(
          // The header: who the prompt is for, and the copy button.
          h.div.class("flex items-center justify-between gap-4 bg-fill-strong px-5 @max-[34rem]:px-4").children(
            h.span.class("py-[0.65rem] text-small tracking-[0.1em] text-ink uppercase").children("agent"),
            h.button
              .class(
                "py-[0.65rem] text-small tracking-[0.1em] uppercase transition-colors duration-150",
                status === "Copied" ? "text-pass" : "text-muted group-hover:text-accent group-active:text-ink"
              )
              .attrs({ type: "button", "aria-label": "Copy" })
              .on("click", StartMessage.ClickedCopy())
              .children(hint(status))
          ),
          // The prompt itself, which copies on a press too.
          h.button
            .class(
              "block w-full px-5 py-4 text-left leading-[1.75] text-ink outline-offset-[-2px] whitespace-nowrap",
              "text-[length:min(0.95rem,calc((100cqw-2.5rem)/37.8))]",
              "@max-[34rem]:px-4 @max-[34rem]:text-center @max-[34rem]:text-[length:min(var(--text-note),calc((100cqw-2rem)/19.5))]"
            )
            .attrs({ type: "button", "aria-label": "Copy the setup prompt for your coding agent" })
            .on("click", StartMessage.ClickedCopy())
            .children(
              ...Array.flatMap(lines, (line, lineIndex) => [
                ...(lineIndex === 0 ? [] : [" ", h.br.class("@min-[34rem]:hidden")]),
                ...Array.map(String.split(line, /(?<address>https:\S+?)(?=\.?(?:\s|$))/u), (part, index) =>
                  index % 2 === 1 ? Address(h, part) : part
                )
              ])
            ),
          h.span
            .class("sr-only")
            .attr("role", "status")
            .children(status !== "Idle" && status)
        )
      )
})

// The next step after copying: the docs, which are on this site. The hero
// centres it under the copy box.
export const DocsLink = <M>(h: Html.H<M>) =>
  h.a
    .class(
      "px-3 py-[0.75rem] font-mono text-note tracking-[0.1em] text-muted uppercase no-underline transition-colors hover:text-accent"
    )
    .attr("href", links.docs)
    .children("Docs for humans ", h.span.attr("aria-hidden", "true").children("→"))
