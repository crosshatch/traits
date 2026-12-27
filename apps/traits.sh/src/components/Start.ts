import { Array, Match, Schema as S, String } from "effect"
import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"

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

const Way = S.Literals(["agent", "terminal"])
type Way = typeof Way.Type
const order = Way.literals

// Two ways to start, each one text: what the reader sees is what they copy.
const ways = {
  agent: [
    "Set up Traits in this project with https://traits.sh/SETUP.md.",
    "Keep my package manager and config, and ask me which model to use."
  ],
  terminal: ["npm install --save-dev traits", "claude mcp add --scope project traits -- npx traits mcp"]
} as const satisfies Record<Way, ReadonlyArray<string>>
const Tabs = Array.map(order, (way) => Html.ref(`Start.${way}`, "button"))

const StartMessage = UiSchema.TaggedEnum({
  ChoseWay: { way: Way },
  PressedTabKey: { key: S.String },
  ClickedCopy: {},
  ChangedStatus: { status: CopyStatus }
})

// With two tabs, every arrow goes to the other one.
const keyTarget = (key: string, way: Way): Way | undefined =>
  Match.value(key).pipe(
    Match.when("Home", () => "agent" as const),
    Match.when("End", () => "terminal" as const),
    Match.whenOr("ArrowLeft", "ArrowRight", () => (way === "agent" ? "terminal" : "agent")),
    Match.orElse(() => undefined)
  )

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

const Line = <M>(h: Html.H<M>, { way, line }: { readonly way: Way; readonly line: string }) =>
  h.span
    .class(
      "block",
      // A prompt the reader sees but does not copy.
      way === "terminal" && "pl-[2ch] -indent-[2ch] before:text-muted before:content-['$_']"
    )
    .children(
      ...Array.map(String.split(line, /(?<address>https:\S+?)(?=\.?(?:\s|$))/u), (part, index) =>
        index % 2 === 1 ? Address(h, part) : part
      )
    )

// The tabs sit in the copy box's header as plain words: the chosen way in ink.
const tab = Array.join(
  [
    "py-[0.65rem] text-small tracking-[0.1em] uppercase transition-colors duration-150",
    "text-faint hover:text-muted",
    "aria-selected:text-ink"
  ],
  " "
)

const hint = (status: CopyStatus) =>
  Match.value(status).pipe(
    Match.when("Copied", () => "copied"),
    Match.when("Copy unavailable", () => "can’t copy"),
    Match.when("Idle", () => "copy"),
    Match.exhaustive
  )

/** The hero's way in: start with an agent or a terminal, then the links. */
export const Start = Html.component({
  name: "Start",
  model: S.Struct({ way: Way, status: CopyStatus }),
  message: StartMessage
}).make({
  init: () => ({ way: "agent" as const, status: "Idle" as const }),
  update: {
    ChoseWay: ($, { way }) => $.evolve({ way, status: "Idle" }),
    PressedTabKey: ($, { key }) => {
      const way = keyTarget(key, $.model.way)
      if (way === undefined) {
        return $.model
      }
      return $.evolve({ way, status: "Idle" }).run(
        HtmlCommand.focus(Array.getUnsafe(Tabs, order.indexOf(way)), () => Component.noop)
      )
    },
    ClickedCopy: ($) =>
      $.run(
        CopyText.make({ text: Array.join(ways[$.model.way], "\n") }).pipe(
          Command.map((status) => StartMessage.ChangedStatus({ status }))
        )
      ),
    ChangedStatus: ($, { status }) => $.evolve({ status })
  },
  view: (h, { status, way }) =>
    // As wide as the copy box's longest line (67ch), the gap and "copy", in its own ch.
    h.div
      .class("mx-auto w-[calc(64ch+2.5rem)] max-w-full text-left font-mono text-[0.95rem] max-sm:text-note")
      .children(
        h.div.class("overflow-hidden bg-fill").children(
          // The header: the two ways in, and the copy button.
          h.div.class("flex items-center justify-between gap-4 bg-fill-strong px-5 max-sm:px-4").children(
            h.div
              .class("flex gap-5")
              .attrs({ role: "tablist", "aria-label": "Start with an agent or a terminal" })
              .on(
                "keydown",
                ({ key }) => (keyTarget(key, way) === undefined ? undefined : StartMessage.PressedTabKey({ key })),
                { preventDefault: true }
              )
              .children(
                Array.map(order, (key, index) =>
                  h.button
                    .class(tab)
                    .key(key)
                    .ref(Array.getUnsafe(Tabs, index))
                    .attrs({
                      type: "button",
                      role: "tab",
                      "aria-selected": `${way === key}`,
                      "aria-controls": "start-command",
                      tabindex: way === key ? "0" : "-1"
                    })
                    .on("click", StartMessage.ChoseWay({ way: key }))
                    .children(key)
                )
              ),
            h.button
              .class(
                "py-[0.65rem] text-small tracking-[0.1em] uppercase transition-colors duration-150",
                status === "Copied" ? "text-pass" : "text-muted hover:text-ink"
              )
              .attrs({ type: "button", "aria-label": "Copy" })
              .on("click", StartMessage.ClickedCopy())
              .children(hint(status))
          ),
          // The prompt itself, which copies on a press too.
          h.button
            .class(
              "block w-full px-5 py-4 text-left leading-[1.75] text-ink outline-offset-[-2px] hover:bg-fill-strong max-sm:px-4",
              "[overflow-wrap:anywhere] transition-colors duration-150"
            )
            .id("start-command")
            .attrs({
              type: "button",
              role: "tabpanel",
              "aria-label":
                way === "agent" ? "Copy the setup prompt for your coding agent" : "Copy the terminal commands"
            })
            .on("click", StartMessage.ClickedCopy())
            .children(...Array.map(ways[way], (line) => Line(h, { way, line }))),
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
      "bg-ink px-5 py-[0.75rem] font-mono text-note tracking-[0.1em] text-paper uppercase no-underline transition-colors hover:bg-accent hover:text-paper"
    )
    .attr("href", links.docs)
    .children("Docs for humans ", h.span.attr("aria-hidden", "true").children("→"))
