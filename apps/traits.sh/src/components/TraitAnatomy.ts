import { Array, Match, pipe, Predicate, String } from "effect"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

import { SiteRoute } from "../routes.ts"
import { Chapter } from "./Chapter.ts"
import { eyebrow, smallNote } from "./Classes.ts"

type FieldValue =
  | string
  | { readonly items: ReadonlyArray<string> }
  | { readonly entries: ReadonlyArray<readonly [key: string, value: FieldValue]> }

type TraitField = {
  readonly name: string
  readonly value: FieldValue
  readonly description: string
  // The field's hue: its key and number in full, its row washed faintly.
  readonly tint: string
}

const body = String.stripMargin(`
|\`\`\`diff
|-// Parse.ts
|-import { InvalidDocumentError } from "./InvalidDocumentError.ts"
|+// Parse.ts: the small error belongs to this operation.
|+export class InvalidDocumentError
|+  extends S.TaggedError<InvalidDocumentError>()("InvalidDocumentError", {
|+    path: S.String,
|+  }) {}
|\`\`\`
`)

const fieldsGuide = SiteRoute.Doc.href({ params: { slug: "traits" } })

const fields: ReadonlyArray<TraitField> = [
  {
    name: "name",
    tint: "var(--color-muted)",
    value: "colocate-small-domain-errors",
    description: "A minimal name with which to reference this trait from chat."
  },
  {
    name: "path",
    tint: "light-dark(#3f6f6a, #8cc2bb)",
    value: '"**/*.ts"',
    description: "Glob patterns for the files the trait applies to, relative to the workspace root."
  },
  {
    name: "content",
    tint: "light-dark(#7a5a7a, #c7a7c7)",
    value: "TaggedError",
    description:
      "Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON."
  },
  {
    name: "subject",
    tint: "var(--color-accent)",
    value: "Modules that declare small domain-specific error types.",
    description: "What to look at. Identifies the thing being assessed."
  },
  {
    name: "assertion",
    tint: "var(--color-pass)",
    value:
      "Define small domain-specific error types alongside the domain operations that produce them rather than creating standalone error modules, unless separate ownership or dependency constraints justify a separate module.",
    description: "What should be true about the subject. The authoritative criterion. Omitted for guidance-only traits."
  },
  {
    name: "purpose",
    tint: "light-dark(#94701d, #d9b25e)",
    value: "Keep small error definitions close to their meaning and avoid unnecessary module fragmentation.",
    description: "The reason behind it. What the preference aims to protect."
  },
  {
    name: "prelude",
    tint: "light-dark(#4f6a8a, #93b0d4)",
    value: { items: ["For each error type this file declares, list the other files that use it."] },
    description:
      "Setup for an agent to carry out before the trait is checked, to gather supporting data or trigger side effects."
  },
  {
    name: "body",
    tint: "var(--color-muted)",
    value: String.trim(body),
    description: "Supporting context, such as examples, with which to interpret the trait. Never hidden requirements."
  }
]

// A field's row, marker, key and bullets take their colour from
// `--field-color`, its tint; the row's wash deepens under the pointer.
const fieldColor = [
  "[--field-color:var(--tint)] bg-[color-mix(in_srgb,var(--color-paper),var(--tint)_5%)]",
  "hover:bg-[color-mix(in_srgb,var(--color-paper),var(--tint)_11%)] focus-within:bg-[color-mix(in_srgb,var(--color-paper),var(--tint)_11%)]"
]

// The specimen's monospaced lines, a little smaller on wide screens.
const specimenText = "text-[clamp(0.9rem,1.25vw,1rem)] leading-[1.6rem] max-md:text-body"

const Key = <M>(h: Html.H<M>, key: string) => h.span.class("text-(--field-color)").children(`${key}:`)

const Block = <M>(h: Html.H<M>, nested: boolean) =>
  h.span.class("flex w-fit max-w-full flex-col gap-[0.15rem]", nested ? "indent-0" : "mt-[0.15rem]")

// A hanging indent, so wrapped lines start under the text, not the bullet.
const hanging = "block pl-[2ch] -indent-[2ch]"

const FieldValueView = <M>(
  h: Html.H<M>,
  { value, nested = false }: { readonly value: FieldValue; readonly nested?: boolean }
): View.Content<M> | string =>
  Predicate.isString(value)
    ? value
    : Block(h, nested).children(
        "items" in value
          ? Array.map(value.items, (item) =>
              h.span
                .class(hanging)
                .key(item)
                .children(h.span.class("text-(--field-color)/70").attr("aria-hidden", "true").children("- "), item)
            )
          : Array.map(value.entries, ([key, entry]) =>
              h.span
                .class(hanging)
                .key(key)
                .children(
                  Key(h, key),
                  Predicate.isString(entry) && " ",
                  FieldValueView(h, { value: entry, nested: true })
                )
            )
      )

const diffLine = (line: string) =>
  Match.value(line).pipe(
    Match.when(String.startsWith("+"), () => "bg-pass/5 text-[0.9em] text-pass box-decoration-clone"),
    Match.when(
      (value) => value !== "---" && pipe(value, String.startsWith("-")),
      () => "bg-fail/5 text-[0.9em] text-fail box-decoration-clone"
    ),
    Match.orElse(() => "text-[0.75em] tracking-[0.04em] text-muted/80")
  )

const Delimiter = <M>(h: Html.H<M>) =>
  h.pre
    .class(
      specimenText,
      "mx-4 py-1 pr-6 pl-[calc(3.5rem+2px)] text-muted max-md:mx-[0.3rem] max-md:pl-[calc(2.75rem+2px)]"
    )
    .children(h.code("---"))

const rowPadding = (field: TraitField, explained: boolean) => {
  if (field.name === "body") {
    return "mt-[0.85rem] mr-6 mb-3 bg-fill px-4 py-[0.85rem] max-md:mr-3 max-md:px-[0.65rem]"
  }
  return explained ? "pt-[0.65rem] pr-6 pb-[0.3rem] max-md:pr-3" : "py-[0.65rem] pr-6 max-md:pr-3"
}

const TraitFieldRow = <M>(
  h: Html.H<M>,
  { field, number, explained }: { readonly field: TraitField; readonly number: string; readonly explained: boolean }
) => [
  field.name === "body" && Delimiter(h).key("body-delimiter"),
  h.div
    .class(
      "relative mx-4 my-[0.65rem] grid grid-cols-[3.5rem_minmax(0,1fr)] transition-colors duration-150",
      "last:mb-4 max-md:mx-[0.3rem] max-md:grid-cols-[2.75rem_minmax(0,1fr)] max-md:last:mb-[0.3rem]",
      ...fieldColor
    )
    .style({ "--tint": field.tint })
    .key(field.name)
    .children(
      h.span
        .class(
          "mt-[0.45rem] grid min-h-11 w-11 place-items-center self-start justify-self-center text-ui text-(--field-color) tabular-nums"
        )
        .attr("aria-hidden", "true")
        .children(number),
      h.div.class("min-w-0").children(
        h.pre
          .class(specimenText, "min-w-0 whitespace-pre-wrap wrap-anywhere", rowPadding(field, explained))
          .id(`anatomy-field-${field.name}`)
          .children(
            h.code(
              field.name === "body" && Predicate.isString(field.value)
                ? Array.map(String.split(field.value, "\n"), (line, index) =>
                    h.span
                      .class(diffLine(line))
                      .key(line)
                      .children(index > 0 && "\n", line)
                  )
                : [
                    Key(h, field.name),
                    Predicate.isString(field.value) && " ",
                    FieldValueView(h, { value: field.value })
                  ]
            )
          ),
        explained &&
          h.p.class("mt-0 mr-6 mb-[0.9rem] text-body leading-[1.6] text-muted max-md:mr-3").children(field.description)
      )
    )
]

/**
 * A trait, each field beside what it means: every field, or only those named,
 * numbered in order.
 */
export const TraitSpecimen = <M>(
  h: Html.H<M>,
  options: {
    readonly only?: ReadonlyArray<string>
    // Whether each field carries its explanation. The docs' specimen does.
    readonly explained?: boolean
  }
) => {
  const shown =
    options.only === undefined ? fields : Array.filter(fields, (field) => options.only!.includes(field.name))
  const complete = shown.length === fields.length
  return h.div
    .class("overflow-hidden bg-fill")
    .attr(
      "aria-label",
      complete
        ? "A complete trait with explanations alongside each of its eight fields"
        : `A trait's ${shown.length} central fields, each with an explanation`
    )
    .children(
      h.div
        .class("flex items-end justify-between gap-4 bg-fill-strong pr-5 pl-4 max-md:pr-3 max-md:pl-[0.3rem]")
        .children(
          h.span
            .class("mt-2 bg-fill px-4 pt-[0.55rem] pb-[0.6rem] font-mono text-note text-ink wrap-anywhere")
            .children("colocate-small-domain-errors.md"),
          h.span
            .class(eyebrow, "pb-[0.6rem] text-small text-faint max-sm:hidden")
            .children(complete ? "A trait, in full" : "A trait, at its core")
        ),
      Delimiter(h).class("mt-4"),
      ...Array.map(shown, (field, index) =>
        TraitFieldRow(h, {
          field,
          number: pipe(`${index + 1}`, String.padStart(2, "0")),
          explained: options.explained ?? true
        })
      ),
      // Without a body the front matter still closes.
      !Array.some(shown, (field) => field.name === "body") && Delimiter(h).class("mb-4")
    )
}

export const TraitAnatomy = <M>(h: Html.H<M>) =>
  Chapter(h, {
    id: "anatomy",
    number: 1,
    title: "Anatomy of a Trait",
    lead: "A trait is a reusable preference your agent learns from your feedback. It describes what matters to you and gives future work context that takes judgment to apply."
  }).children(
    h.blockquote
      .class(
        "mt-0 mb-14 max-w-[60rem] font-serif text-[clamp(1.6rem,3.2vw,2.4rem)] leading-[1.25] tracking-[-0.01em] text-pretty italic"
      )
      .children(
        h.span.class("text-accent").attr("aria-hidden", "true").children("\u201C"),
        "Keep small errors beside the operations that produce them, unless ownership or dependencies justify separating them.",
        h.span.class("text-accent").attr("aria-hidden", "true").children("\u201D")
      ),
    h.div.children(TraitSpecimen(h, { explained: false, only: ["subject", "assertion", "purpose", "prelude"] })),
    h.p
      .class(smallNote, "mt-6 mb-0 px-1")
      .children(
        "Four of its eight fields. The others name it, scope it to files, and give it examples. ",
        h.a.class("text-accent no-underline hover:text-ink").attr("href", fieldsGuide).children("Every field →")
      )
  )
