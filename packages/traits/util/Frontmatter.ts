import { Cause, Effect, Match, pipe, Schema as S, String } from "effect"
import { CliError } from "effect/cli"
import * as Yaml from "yaml"

import { Column } from "../schema/Column.ts"
import type { Input } from "../schema/Input.ts"
import { Line } from "../schema/Line.ts"

export class MissingFrontmatterError extends S.TaggedError<MissingFrontmatterError>()("MissingFrontmatterError", {
  path: S.String
}) {
  override get message() {
    return "Document must start with YAML frontmatter"
  }
}

export class UnterminatedFrontmatterError extends S.TaggedError<UnterminatedFrontmatterError>()(
  "UnterminatedFrontmatterError",
  { path: S.String }
) {
  override get message() {
    return "Frontmatter is missing its closing delimiter"
  }
}

export class InvalidYamlError extends S.TaggedError<InvalidYamlError>()("InvalidYamlError", {
  path: S.String,
  line: Line.pipe(S.optional),
  column: Column.pipe(S.optional),
  cause: S.Defect()
}) {
  override get message() {
    const where = Match.value({ line: this.line, column: this.column }).pipe(
      Match.when(
        ({ line }) => line === undefined,
        () => ""
      ),
      Match.when(
        ({ column }) => column === undefined,
        ({ line }) => ` at line ${line}`
      ),
      Match.orElse(({ line, column }) => ` at line ${line}, column ${column}`)
    )
    const reason =
      this.cause instanceof Yaml.YAMLParseError
        ? pipe(this.cause.message, String.replace(/ at line \d+, column \d+:[\s\S]*$/u, ""))
        : Cause.pretty(Cause.die(this.cause))
    return `Invalid YAML frontmatter${where}: ${reason}`
  }
  // The message already says what the cause does, so a description of this error stops here.
  override get [CliError.userMessage]() {
    return this.message
  }
}

const isLine = S.is(Line)
const isColumn = S.is(Column)
const OPENING = /^---(?:\r?\n|$)/u
const FRONTMATTER = /^---\r?\n(?<yaml>(?:[^\n]*\n)*?)---(?:\r?\n|$)/u

export const parse = <T extends S.Top>(schema: T) => {
  const decode = S.decodeUnknownEffect(S.toCodecJson(schema), { onExcessProperty: "error" })
  return Effect.fn("Frontmatter.parse")(function* (input: Input) {
    const match = FRONTMATTER.exec(input.content)
    if (match === null) {
      return yield* OPENING.test(input.content)
        ? UnterminatedFrontmatterError.make({ path: input.path })
        : MissingFrontmatterError.make({ path: input.path })
    }
    const yaml = match.groups?.yaml ?? ""
    const body = pipe(input.content, String.slice(match[0].length), String.trim)
    const frontmatter = yield* Effect.try({
      try: (): unknown => Yaml.parse(yaml),
      catch: (cause) => {
        const position = cause instanceof Yaml.YAMLParseError ? cause.linePos?.[0] : undefined
        const line = position && position.line + 1
        const column = position?.col
        return InvalidYamlError.make({
          path: input.path,
          line: isLine(line) ? line : undefined,
          column: isColumn(column) ? column : undefined,
          cause
        })
      }
    }).pipe(Effect.flatMap(decode))
    return { frontmatter, body }
  })
}

export interface SerializeInput<T extends S.Top> {
  readonly frontmatter: T["Type"]
  readonly body?: string | undefined
}

/** Writes text as its frontmatter, encoded by the schema as `parse` decodes it, and the body after it. */
export const serialize = <T extends S.Top>(schema: T) => {
  const encode = S.encodeEffect(S.toCodecJson(schema), { onExcessProperty: "error" })
  return Effect.fn("Frontmatter.serialize")(function* (input: SerializeInput<T>) {
    const frontmatter = yield* encode(input.frontmatter)
    return `---\n${Yaml.stringify(frontmatter, { blockQuote: "literal", lineWidth: 0 })}---\n${input.body ?? ""}`
  })
}
