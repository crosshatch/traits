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

const prompt =
  "Set up or upgrade Traits here with https://traits.sh/SETUP.md. Keep my package manager. Ask before choosing or replacing anything."

const StartMessage = UiSchema.TaggedEnum({
  MovedPointer: { x: S.Finite, y: S.Finite },
  LeftPointer: {},
  ClickedCopy: {},
  ChangedStatus: { status: CopyStatus }
})

// An address may only wrap before a slash of its path, never inside
// "https://", and is printed in the accent.
const Address = <M>(h: Html.H<M>, url: string) => {
  const [scheme, rest] = String.split(url, "://")
  return h.span
    .class("text-accent")
    .children(
      ...Array.flatMap(String.split(rest ?? "", "/"), (part, index) =>
        index === 0 ? [`${scheme}://${part}`] : [h.wbr, `/${part}`]
      )
    )
}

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
      $.run(CopyText.make({ text: prompt }).pipe(Command.map((status) => StartMessage.ChangedStatus({ status })))),
    ChangedStatus: ($, { status }) => $.evolve({ status })
  },
  view: (h, { lit, status, x, y }) =>
    // As wide as the copy box's longest line (67ch) and its padding, in its own ch.
    h.div
      .class(
        "copy-spot group mx-auto w-[calc(67ch+2.5rem)] max-w-full text-left font-mono text-[0.95rem] max-sm:w-full max-sm:text-note"
      )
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
          h.div.class("flex items-center justify-between gap-4 bg-fill-strong px-5 max-sm:px-4").children(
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
              "block w-full px-5 py-4 text-left leading-[1.75] text-ink outline-offset-[-2px] max-sm:px-4",
              "[overflow-wrap:anywhere]"
            )
            .attrs({ type: "button", "aria-label": "Copy the setup prompt for your coding agent" })
            .on("click", StartMessage.ClickedCopy())
            .children(
              ...Array.map(String.split(prompt, /(?<address>https:\S+?)(?=\.?(?:\s|$))/u), (part, index) =>
                index % 2 === 1 ? Address(h, part) : part
              )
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
