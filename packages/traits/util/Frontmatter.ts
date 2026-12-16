import { Cause, Effect, pipe, Schema as S, String } from "effect"
import { CliError } from "effect/cli"
import * as Yaml from "yaml"

const Position = S.Int.check(S.isGreaterThan(0)).pipe(S.optional)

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
  line: Position,
  column: Position,
  cause: S.Defect()
}) {
  override get message() {
    const where =
      this.line === undefined
        ? ""
        : ` at line ${this.line}${this.column === undefined ? "" : `, column ${this.column}`}`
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

const OPENING = /^---(?:\r?\n|$)/u
const FRONTMATTER = /^---\r?\n(?<yaml>(?:[^\n]*\n)*?)---(?:\r?\n|$)/u

export interface ParseInput {
  readonly text: string
  readonly path: string
}

export interface ParseResult<T> {
  readonly frontmatter: T
  readonly body: string
}

export const parse = <T extends S.Top>(schema: T) => {
  const decode = S.decodeUnknownEffect(S.toCodecJson(schema), { onExcessProperty: "error" })
  return Effect.fn("Frontmatter.parse")(function* (input: ParseInput) {
    const match = FRONTMATTER.exec(input.text)
    if (match === null) {
      return yield* OPENING.test(input.text)
        ? UnterminatedFrontmatterError.make({ path: input.path })
        : MissingFrontmatterError.make({ path: input.path })
    }
    const yaml = match.groups?.yaml ?? ""
    const body = pipe(input.text, String.slice(match[0].length), String.trim)
    const frontmatter = yield* Effect.try({
      try: (): unknown => Yaml.parse(yaml),
      catch: (cause) => {
        const position = cause instanceof Yaml.YAMLParseError ? cause.linePos?.[0] : undefined
        return InvalidYamlError.make({
          path: input.path,
          line: position && position.line + 1,
          column: position?.col,
          cause
        })
      }
    }).pipe(Effect.flatMap(decode))
    return { frontmatter, body } satisfies ParseResult<T["Type"]>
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
