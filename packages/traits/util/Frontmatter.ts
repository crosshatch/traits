import * as Cause from "effect/Cause"
import * as CliError from "effect/cli/CliError"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"
import * as String from "effect/String"
import * as Yaml from "yaml"

import { Column, type Input, Line } from "../schema/index.ts"

export class MissingFrontmatterError extends S.TaggedError<
  MissingFrontmatterError,
  { readonly brand: unique symbol }
>()("MissingFrontmatterError", {
  path: S.String
}) {
  override get message() {
    return "Document must start with YAML frontmatter"
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}

export class UnterminatedFrontmatterError extends S.TaggedError<
  UnterminatedFrontmatterError,
  { readonly brand: unique symbol }
>()("UnterminatedFrontmatterError", { path: S.String }) {
  override get message() {
    return "Frontmatter is missing its closing delimiter"
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}

export class InvalidYamlError extends S.TaggedError<InvalidYamlError, { readonly brand: unique symbol }>()(
  "InvalidYamlError",
  {
    path: S.String,
    line: Line.pipe(S.optionalKey),
    column: Column.pipe(S.optionalKey),
    cause: S.Defect()
  }
) {
  override get message() {
    const column = this.column === undefined ? "" : `, column ${this.column}`
    const where = this.line === undefined ? "" : ` at line ${this.line}${column}`
    const reason = S.is(S.instanceOf(Yaml.YAMLParseError))(this.cause)
      ? pipe(this.cause.message, String.replace(/ at line \d+, column \d+:[\s\S]*$/u, ""))
      : Cause.pretty(Cause.die(this.cause))
    return `Invalid YAML frontmatter${where}: ${reason}`
  }

  // The message already says what the cause does, so a description of this error stops here.
  override get [CliError.userMessage]() {
    return this.message
  }
}

export const parse = <T extends S.Top>(schema: T) => {
  const decode = S.decodeUnknownEffect(S.toCodecJson(schema), { onExcessProperty: "error" })
  return Effect.fn("Frontmatter.parse")(function* (input: Input) {
    const match = /^---\r?\n(?<yaml>(?:[^\n]*\n)*?)---(?:\r?\n|$)/u.exec(input.content)
    if (match === null) {
      return yield* /^---(?:\r?\n|$)/u.test(input.content)
        ? UnterminatedFrontmatterError.make({ path: input.path })
        : MissingFrontmatterError.make({ path: input.path })
    }
    const yaml = match.groups?.yaml ?? ""
    const body = pipe(input.content, String.slice(match[0].length), String.trim)
    return yield* Effect.try({
      try: (): unknown => Yaml.parse(yaml),
      catch: (cause) => {
        const position = S.is(S.instanceOf(Yaml.YAMLParseError))(cause) ? cause.linePos?.[0] : undefined
        const line = position && position.line + 1
        const column = position?.col
        return InvalidYamlError.make({
          path: input.path,
          ...(S.is(Line)(line) && { line }),
          ...(S.is(Column)(column) && { column }),
          cause
        })
      }
    }).pipe(
      Effect.flatMap(decode),
      Effect.map((frontmatter) => ({ frontmatter, body }))
    )
  })
}

export interface SerializeInput<T extends S.Top> {
  readonly frontmatter: T["Type"]
  readonly body?: string | undefined
}

/** Writes text as its frontmatter, encoded by the schema as `parse` decodes it, and the body after it. */
export const serialize = <T extends S.Top>(schema: T) => {
  const encode = S.encodeEffect(S.toCodecJson(schema), { onExcessProperty: "error" })
  return Effect.fn("Frontmatter.serialize")((input: SerializeInput<T>) =>
    encode(input.frontmatter).pipe(
      Effect.map(
        (frontmatter) =>
          `---\n${Yaml.stringify(frontmatter, { blockQuote: "literal", lineWidth: 0 })}---\n${input.body ?? ""}`
      )
    )
  )
}
