import { Array, String } from "effect"
import type { Html } from "effect/ui/html"

import { SiteRoute } from "../routes.ts"
import { Chapter } from "./Chapter.ts"
import { smallNote, subhead } from "./Classes.ts"

const guide = (slug: string) => SiteRoute.Doc.href({ params: { slug } })

const savings = [
  {
    title: "Asked once",
    text: "An unchanged file, trait and model are never asked about again. Renaming a trait, changing its filters or moving the threshold keeps every answer.",
    link: guide("how-checks-work")
  },
  {
    title: "Shared by worktrees",
    text: "Every worktree of a repository reads one local database, so a branch reuses what any other has already decided.",
    link: guide("local-database")
  },
  {
    title: "Shared with CI",
    text: "The GitHub Action keeps its decisions as a workflow artifact for the next run, and `traits pull` brings them to your machine at no cost.",
    link: guide("github-action")
  },
  {
    title: "Only what applies",
    text: "Path and content filters pair each file with the traits that concern it. Nothing else is asked.",
    link: guide("scope")
  },
  {
    title: "Small, batched answers",
    text: "Up to 64 questions share one request, and the model picks one of three outcomes rather than writing an explanation.",
    link: guide("how-checks-work")
  },
  {
    title: "A weekly cap",
    text: "A weekly allowance in US dollars, shared across worktrees, caps what checks spend. A check it stops picks up where it left off.",
    link: guide("allowance")
  }
] as const

const Prose = <M>(h: Html.H<M>, text: string) =>
  Array.map(String.split(text, "`"), (part, index) =>
    index % 2 === 1 ? h.code.class("font-mono text-[0.88em] text-ink").children(part) : part
  )

/**
 * What a check costs and why it stays low: the ways a saved answer is
 * reused.
 */
export const Cost = <M>(h: Html.H<M>) =>
  Chapter(h, {
    id: "cost",
    number: 4,
    title: "Paid for once",
    lead: "Every answer is saved the moment it returns and reused wherever the same question comes up again. The first check costs the most; later ones pay only for what changed."
  }).children(
    h.div.class("grid grid-cols-3 gap-x-12 gap-y-12 max-lg:grid-cols-2 max-sm:grid-cols-1").children(
      ...Array.map(savings, (saving) =>
        h.article
          .class("min-w-0 border-t border-rule pt-7")
          .key(saving.title)
          .children(
            h.h3
              .class(subhead, "mt-0 mb-3 text-[1.6rem]")
              .children(
                h.a.class("text-ink no-underline hover:text-accent").attr("href", saving.link).children(saving.title)
              ),
            h.p.class("m-0 text-[1.1rem] leading-[1.65] text-muted").children(...Prose(h, saving.text))
          )
      )
    ),
    h.p
      .class(smallNote, "mt-14 mb-0 max-w-[36rem]")
      .children(
        ...Prose(
          h,
          "Adopting Traits on a large codebase? `traits baseline` accepts it as it stands without asking a model. "
        ),
        h.a.class("text-accent no-underline hover:text-ink").attr("href", guide("allowance")).children("Cost →")
      )
  )
