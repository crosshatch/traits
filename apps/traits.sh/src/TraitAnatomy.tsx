import { Array, Match, pipe, Predicate, String } from "effect"

type FieldValue =
  | string
  | { readonly items: ReadonlyArray<string> }
  | { readonly entries: ReadonlyArray<readonly [key: string, value: FieldValue]> }

type TraitField = {
  readonly name: string
  readonly number: string
  readonly value: FieldValue
  readonly description: string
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

const fields: ReadonlyArray<TraitField> = [
  {
    name: "name",
    number: "01",
    value: "colocate-small-domain-errors",
    description: "A minimal name with which to reference this trait from chat."
  },
  {
    name: "lineage",
    number: "02",
    value: {
      entries: [
        ["from", { items: ["colocate-error-types"] }],
        ["because", "Split from the broader trait so that only small errors are kept beside their operations."]
      ]
    },
    description:
      "The traits this one descends from and why: one it was split from, renamed from, or merged out of. Omitted when it has no predecessors."
  },
  {
    name: "revision",
    number: "03",
    value: "Narrowed the subject to modules that declare errors, after barrels that only re-export them were flagged.",
    description:
      "Why the trait was last revised. Earlier reasons are kept in its history. Omitted until its first revision."
  },
  {
    name: "path",
    number: "04",
    value: '"**/*.ts"',
    description: "Glob patterns for the files the trait applies to, relative to the workspace root."
  },
  {
    name: "content",
    number: "05",
    value: "TaggedError",
    description:
      "Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON."
  },
  {
    name: "subject",
    number: "06",
    value: "Modules that declare small domain-specific error types.",
    description: "What to look at. Identifies the thing being assessed."
  },
  {
    name: "assertion",
    number: "07",
    value:
      "Define small domain-specific error types alongside the domain operations that produce them rather than creating standalone error modules, unless separate ownership or dependency constraints justify a separate module.",
    description: "What should be true about the subject. The authoritative criterion. Omitted for guidance-only traits."
  },
  {
    name: "purpose",
    number: "08",
    value: "Keep small error definitions close to their meaning and avoid unnecessary module fragmentation.",
    description: "The reason behind it. What the preference aims to protect."
  },
  {
    name: "prelude",
    number: "09",
    value: { items: ["For each error type this file declares, list the other files that use it."] },
    description:
      "Setup for an agent to carry out before the trait is checked, to gather supporting data or trigger side effects."
  },
  {
    name: "body",
    number: "10",
    value: String.trim(body),
    description: "Supporting context, such as examples, with which to interpret the trait. Never hidden requirements."
  }
]

const FieldValueView = (props: { readonly value: FieldValue }): React.ReactNode => {
  const { value } = props
  if (Predicate.isString(value)) {
    return value
  }
  return (
    <span className="anatomy-block">
      {"items" in value
        ? Array.map(value.items, (item) => (
            <span className="anatomy-item" key={item}>
              <span className="anatomy-bullet" aria-hidden="true">
                -{" "}
              </span>
              {item}
            </span>
          ))
        : Array.map(value.entries, ([key, entry]) => (
            <span className="anatomy-entry" key={key}>
              <span className="anatomy-key">{key}:</span>
              {Predicate.isString(entry) && " "}
              <FieldValueView value={entry} />
            </span>
          ))}
    </span>
  )
}

const TraitFieldRow = (props: { readonly field: TraitField }) => {
  const { field } = props
  return (
    <>
      {field.name === "body" && (
        <pre className="anatomy-delimiter">
          <code>---</code>
        </pre>
      )}
      <div className="anatomy-row" data-field={field.name}>
        <span className="anatomy-marker" aria-hidden="true">
          {field.number}
        </span>
        <div className="anatomy-field-content">
          <pre className="anatomy-example" id={`anatomy-field-${field.name}`}>
            <code>
              {field.name === "body" && Predicate.isString(field.value) ? (
                Array.map(String.split(field.value, "\n"), (line, index) => (
                  <span
                    className="anatomy-diff-line"
                    data-change={Match.value(line).pipe(
                      Match.when(String.startsWith("+"), () => "added"),
                      Match.when(
                        (value) => value !== "---" && pipe(value, String.startsWith("-")),
                        () => "removed"
                      ),
                      Match.orElse(() => "context")
                    )}
                    key={line}
                  >
                    {index > 0 && "\n"}
                    {line}
                  </span>
                ))
              ) : (
                <>
                  <span className="anatomy-key">{field.name}:</span>
                  {Predicate.isString(field.value) && " "}
                  <FieldValueView value={field.value} />
                </>
              )}
            </code>
          </pre>
          <p className="anatomy-field-description">{field.description}</p>
        </div>
      </div>
    </>
  )
}

export const TraitAnatomy = () => (
  <section className="chapter margin-green trait-anatomy" id="anatomy" aria-labelledby="anatomy-title">
    <div className="chapter-heading">
      <p className="eyebrow">Chapter I</p>
      <h2 id="anatomy-title">Anatomy of a Trait</h2>
    </div>
    <div className="prose lead">
      <p>
        <span className="drop-cap">A</span> trait is a reusable preference your agent learns from your feedback. It
        describes what matters to you and gives future work context that takes judgment to apply.
      </p>
    </div>
    <figure className="anatomy-feedback">
      <figcaption className="eyebrow">It starts with your feedback</figcaption>
      <blockquote>
        “Keep small errors beside the operations that produce them, unless ownership or dependencies justify separating
        them.”
      </blockquote>
    </figure>
    <div className="anatomy-specimen">
      <div className="anatomy-diagram" aria-label="A complete trait with explanations alongside each of its ten fields">
        <div className="anatomy-filename">
          <span className="anatomy-document-label">A TRAIT, IN FULL</span>
          <code>traits/colocate-small-domain-errors.md</code>
        </div>
        <pre className="anatomy-delimiter">
          <code>---</code>
        </pre>
        {Array.map(fields, (field) => (
          <TraitFieldRow key={field.name} {...{ field }} />
        ))}
      </div>
    </div>
    <p className="anatomy-payoff">
      One correction. <span aria-hidden="true">→</span>{" "}
      <em>A preference your agent can carry into every future task.</em>
    </p>
  </section>
)
