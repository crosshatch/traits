import * as Array from "effect/Array"
import * as S from "effect/Schema"
import * as String from "effect/String"
import * as Command from "effect/ui/Command"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"
import highlighted from "virtual:docs/highlight"

import { CopyStatus, CopyText } from "../clipboard/commands/CopyText.ts"

// A fenced block in the docs: its language as a caption, Shiki's tokens
// coloured from the design tokens, and a copy button.

const CodeBlockMessage = UiSchema.TaggedEnum({
  ClickedCopy: {},
  ChangedStatus: { status: CopyStatus }
})

const highlightMarker = /\s*(?:\/\/|#)\s*\[!code highlight\]\s*$/u

const languageNames: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  typescript: "TypeScript",
  js: "JavaScript",
  javascript: "JavaScript",
  json: "JSON",
  jsonc: "JSON",
  sh: "Shell",
  bash: "Shell",
  shell: "Shell",
  console: "Shell",
  yaml: "YAML",
  yml: "YAML",
  md: "Markdown",
  markdown: "Markdown",
  toml: "TOML",
  diff: "Diff",
  sql: "SQL",
  text: "Text"
}

const unnumbered = new Set(["", "sh", "bash", "shell", "console", "text"])

export const CodeBlock = Html.component({
  name: "DocCodeBlock",
  props: S.Struct({ language: S.String, code: S.String }),
  model: S.Struct({ status: CopyStatus }),
  message: CodeBlockMessage
}).make({
  init: () => ({ status: "Idle" as const }),
  update: {
    ClickedCopy: ($) =>
      $.run(
        CopyText.make({
          text: Array.join(
            Array.map(String.split($.props.code, "\n"), (line) => String.replace(line, highlightMarker, "")),
            "\n"
          )
        }).pipe(Command.map((status) => CodeBlockMessage.ChangedStatus({ status })))
      ),
    ChangedStatus: ($, { status }) => $.evolve({ status })
  },
  view: (h, { status }) => {
    const { code, language } = h.props
    const source = String.split(code, "\n")
    const lines = highlighted[`${language}\n${code}`] ?? Array.map(source, (line) => [[line, "foreground"] as const])
    const numbered = !unnumbered.has(language) && lines.length >= 4
    return h.figure.class("group/code relative my-6 overflow-hidden bg-fill").children(
      h.div
        .class(
          "flex items-center justify-between gap-4 pr-2 pl-4",
          language === "" ? "absolute top-2 right-0" : "pt-[0.45rem]"
        )
        .children(
          language !== "" &&
            h.figcaption
              .class("font-mono text-caption tracking-[0.08em] text-faint uppercase")
              .children(languageNames[language] ?? language),
          h.button
            .class(
              "bg-fill-strong px-2 py-[0.2rem] font-mono text-small text-muted hover:text-ink active:opacity-75",
              status === "Idle" &&
                "opacity-0 group-hover/code:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
            )
            .attrs({ type: "button", "aria-label": "Copy code" })
            .on("click", CodeBlockMessage.ClickedCopy())
            .children(status === "Idle" ? "Copy" : status)
        ),
      h.pre.class("ligatures m-0 overflow-x-auto py-3 font-mono text-note leading-[1.7]").children(
        h.code.class("block w-max min-w-full").children(
          ...Array.map(lines, (tokens, index) => {
            const marked = highlightMarker.test(source[index] ?? "")
            return h.span
              .class(
                "flex min-h-[1lh] pr-4",
                numbered ? "pl-2" : "pl-4",
                marked && "bg-accent-soft shadow-[inset_2px_0_0_var(--color-accent)]"
              )
              .children(
                numbered &&
                  h.span
                    .class("mr-4 inline-block w-[3ch] shrink-0 text-right text-faint select-none")
                    .attr("aria-hidden", "true")
                    .children(`${index + 1}`),
                h.span.children(
                  ...Array.map(tokens, ([raw, colour, italic]) => {
                    const text = marked ? String.replace(raw, highlightMarker, "") : raw
                    return colour === "foreground" && italic === undefined
                      ? text
                      : h.span
                          .class(italic === 1 && "italic")
                          .style({ color: `var(--code-${colour})` })
                          .children(text)
                  })
                )
              )
          })
        )
      ),
      h.span
        .class("sr-only")
        .attr("role", "status")
        .children(status !== "Idle" && status)
    )
  }
})
