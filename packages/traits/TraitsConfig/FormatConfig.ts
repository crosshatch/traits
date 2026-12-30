import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as ChildProcess from "effect/process/ChildProcess"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"

import { GitRoot } from "../Git/index.ts"
import { Checks } from "../schema/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"

/** A formatter that reads text on standard input and writes it formatted to standard output. */
export type FormatConfig = typeof FormatConfig.Type
export const FormatConfig = S.Struct({
  /** The formatter executable or wrapper script to run from the project root. */
  command: S.String.check(Checks.isNonBlankPattern).annotateKey({
    description: "The formatter executable or wrapper script to run from the project root."
  }),
  /** Arguments that make the formatter read standard input and write the result to standard output. A standalone {path} argument becomes the project-relative path of the file being written, for formatters that choose a parser by file name. */
  args: S.Array(S.String)
    .annotateKey({
      description:
        "Arguments that make the formatter read standard input and write the result to standard output. A standalone {path} argument becomes the project-relative path of the file being written, for formatters that choose a parser by file name."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([])))
}).annotate({
  description:
    "A formatter command for the files Traits writes. It receives a file's text on standard input and its standard output is written in its place. Traits writes two-space JSON when omitted."
})

/** The text as the formatter returns it for the file at a project-relative path. */
export const format = Effect.fn("FormatConfig.format")(function* (params: {
  readonly config: FormatConfig
  readonly path: string
  readonly text: string
}) {
  const { root } = yield* GitRoot
  return yield* ChildProcess.make(
    params.config.command,
    Array.map(params.config.args, (arg) => (arg === "{path}" ? params.path : arg)),
    {
      cwd: root,
      extendEnv: true,
      stdout: "pipe",
      stderr: "pipe",
      stdin: Stream.make(new TextEncoder().encode(params.text))
    }
  ).pipe(ProcessUtil.run, ProcessUtil.checked)
})
