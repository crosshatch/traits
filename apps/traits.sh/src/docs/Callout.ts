import type * as Html from "effect/ui/html/Html"
import type * as Markdown from "effect/ui/html/Markdown"

import { eyebrow } from "../components/Classes.ts"

// `:::Callout{tone="…"}`: an aside that the reader shouldn't miss.

export type Tone = "note" | "tip" | "warning"

const tones: Record<Tone, { readonly label: string; readonly colour: string }> = {
  note: { label: "Note", colour: "[--tone:var(--color-muted)]" },
  tip: { label: "Tip", colour: "[--tone:var(--color-pass)]" },
  warning: { label: "Warning", colour: "[--tone:var(--color-accent)]" }
}

export const Callout = <M>(
  h: Html.H<M>,
  {
    tone,
    title,
    content
  }: { readonly tone: Tone; readonly title: string | undefined; readonly content: Markdown.InlineContent<M> }
) =>
  h.aside
    .class(
      tones[tone].colour,
      "my-8 border-l-2 border-(--tone) py-1 pl-6 *:last:mb-0 [&>div>*:first-child]:mt-0 [&>div>*:last-child]:mb-0"
    )
    .attr("role", "note")
    .children(
      h.p.class(eyebrow, "m-0 mb-2 text-eyebrow text-(--tone)").children(title ?? tones[tone].label),
      h.div.children(content)
    )
