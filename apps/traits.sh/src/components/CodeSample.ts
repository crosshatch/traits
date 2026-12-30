import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"
import * as String from "effect/String"
import * as Command from "effect/ui/Command"
import * as Html from "effect/ui/html/Html"
import * as UiSchema from "effect/ui/UiSchema"

import { CopyStatus, CopyText } from "../clipboard/commands/CopyText.ts"

// Not on the page yet: a titled, numbered code listing with a copy button.

const CodeSampleMessage = UiSchema.TaggedEnum({
  ClickedCopy: {},
  ChangedStatus: { status: CopyStatus }
})

export const CodeSample = Html.component({
  name: "CodeSample",
  props: S.Struct({ title: S.String, code: S.String }),
  model: S.Struct({ status: CopyStatus }),
  message: CodeSampleMessage
}).make({
  init: () => ({ status: "Idle" as const }),
  update: {
    ClickedCopy: ($) =>
      $.run(
        CopyText.make({ text: String.trim($.props.code) }).pipe(
          Command.map((status) => CodeSampleMessage.ChangedStatus({ status }))
        )
      ),
    ChangedStatus: ($, { status }) => $.evolve({ status })
  },
  view: (h, { status }) =>
    h.div.class("min-w-0 overflow-hidden bg-fill").children(
      h.div.class("flex items-center justify-between gap-3 bg-fill-strong px-4 py-3 font-mono text-small").children(
        h.span.class("wrap-anywhere").children(h.props.title),
        h.button
          .class("shrink-0 bg-paper px-2 py-[0.35rem] hover:text-ink active:opacity-75")
          .attrs({ type: "button", "aria-label": `Copy ${h.props.title}` })
          .on("click", CodeSampleMessage.ClickedCopy())
          .children(status === "Idle" ? "Copy" : status)
      ),
      h.pre
        .class(
          "overflow-x-auto px-4 py-[1.35rem] text-[0.875rem] leading-[1.85] max-sm:px-2 max-sm:py-4 max-sm:text-[0.68rem]"
        )
        .children(
          h.code(
            pipe(
              String.trim(h.props.code),
              String.split("\n"),
              Array.map((line, index) =>
                h.span
                  .class("flex min-h-[1.85em] whitespace-pre")
                  .key(`${index}`)
                  .children(
                    h.span
                      .class(
                        "inline-block min-w-[2.1rem] pr-3 text-right text-small text-faint select-none max-sm:min-w-6"
                      )
                      .attr("aria-hidden", "true")
                      .children(`${index + 1}`),
                    h.span.class(pipe(line, String.trim, String.startsWith("//")) && "text-faint").children(line)
                  )
              )
            )
          )
        ),
      h.span
        .class("sr-only")
        .attr("role", "status")
        .children(status !== "Idle" && status)
    )
})
