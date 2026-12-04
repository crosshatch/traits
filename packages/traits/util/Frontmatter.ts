import { Effect, pipe, Schema as S, String } from "effect"
import * as Yaml from "yaml"

import { Position } from "./Position.ts"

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
    return "Invalid YAML frontmatter"
  }
}

const OPENING = /^---(?:\r?\n|$)/u
const FRONTMATTER = /^---\r?\n(?<yaml>(?:[^\n]*\n)*?)---(?:\r?\n|$)/u

export interface ParseResult<T> {
  readonly frontmatter: T
  readonly body: string
}

export const parse = <Schema extends S.Top>(schema: Schema) =>
  Effect.fn("Frontmatter.parse")(function* (input: { readonly text: string; readonly path: string }) {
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
    }).pipe(Effect.flatMap(S.decodeUnknownEffect(schema, { onExcessProperty: "error" })))
    return { frontmatter, body } satisfies ParseResult<Schema["Type"]>
  })

export const serialize = (input: { readonly frontmatter: unknown; readonly body?: string | undefined }): string =>
  `---\n${Yaml.stringify(input.frontmatter, { blockQuote: "literal", lineWidth: 0 })}---\n${input.body ?? ""}`
