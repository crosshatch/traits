import { Array } from "effect"
import type { Html } from "effect/ui/html"

import { SiteRoute } from "../routes.ts"
import { Chapter } from "./Chapter.ts"
import { subhead } from "./Classes.ts"

const guide = (slug: string) => SiteRoute.Doc.href({ params: { slug } })

// The three places Traits runs. Each reads the same traits and shares the
// same saved decisions; the docs carry the detail.
const places = [
  {
    title: "Coding Agents",
    command: "traits mcp",
    text: "Your agent’s harness starts it. The agent reflects, proposes, checks and fixes through its tools, drawing on a weekly allowance you set.",
    link: guide("mcp")
  },
  {
    title: "CLI",
    command: "traits check",
    text: "Check the project, fix or review what it finds, find tensions, and manage the allowance and the journal. Every command is scriptable.",
    link: guide("cli")
  },
  {
    title: "GitHub Action",
    command: "crosshatch/traits",
    text: "Fails the step when code deviates from your traits. It installs its own CLI, needs no Node project, and never commits.",
    link: guide("github-action")
  }
] as const

export const Anywhere = <M>(h: Html.H<M>) =>
  Chapter(h, {
    id: "anywhere",
    number: 3,
    title: "Use traits everywhere",
    tint: "light-dark(#7a5cd0, #a996f2)",
    lead: "Inside your agent, at your terminal, and on every pull request. All three read the same traits and share the same saved decisions."
  })
    .class("chapter-glow")
    .children(
      // Three open columns parted by hairlines; on narrow screens, rows.
      h.div
        .class("grid grid-cols-3 max-lg:grid-cols-1", "divide-x divide-rule max-lg:divide-x-0 max-lg:divide-y")
        .children(
          ...Array.map(places, (place) =>
            h.article
              .class("min-w-0 px-9 first:pl-0 last:pr-0 max-lg:px-0 max-lg:py-7 max-lg:first:pt-0 max-lg:last:pb-0")
              .key(place.title)
              .children(
                h.h3
                  .class(subhead, "mt-0 mb-3 text-[1.9rem]")
                  .children(
                    h.a
                      .class("text-ink no-underline hover:text-accent")
                      .attr("href", place.link)
                      .children(
                        place.title,
                        h.span.class("ml-2 text-[0.7em] text-accent").attr("aria-hidden", "true").children("→")
                      )
                  ),
                h.p.class("m-0 font-mono text-note text-muted").children(place.command),
                h.p.class("mt-4 mb-0 text-[1.1rem] leading-[1.65] text-muted").children(place.text)
              )
          )
        )
    )
