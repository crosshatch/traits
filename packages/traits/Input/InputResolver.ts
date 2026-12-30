import * as CliError from "effect/cli/CliError"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { constTrue, pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

import { GitRoot } from "../Git/index.ts"
import { GlobPatterns, Input, WorkspacePath } from "../schema/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as CauseUtil from "../util/CauseUtil.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"

export class InputResolutionError extends S.TaggedError<InputResolutionError, { readonly brand: unique symbol }>()(
  "InputResolutionError",
  {
    path: WorkspacePath,
    cause: S.Defect()
  }
) {
  override readonly [Runtime.errorExitCode] = 2
  override get message() {
    return `The file ${this.path} could not be resolved.`
  }

  override get [CliError.userMessage]() {
    return `${this.message} ${CauseUtil.rootMessage(this.cause)}`
  }
}

/** The sorted paths of the files to check: those Git lists, narrowed by include and exclude. */
export const select = Effect.gen(function* () {
  const { include, exclude } = yield* CurrentTraitsConfig
  const included = include === undefined ? constTrue : GlobPatterns.covering(include)
  const excluded = GlobPatterns.covering(exclude)
  return yield* WorkspaceFiles.select((file) => included(file) && !excluded(file))
}).pipe(Effect.withSpan("Input.select"))

/** How many bytes one of the files to check holds on disk. */
export const size = Effect.fn("Input.size")(
  function* (file: WorkspacePath) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    return yield* fs.stat(path.join(root, file)).pipe(Effect.map((info) => Number(info.size)))
  },
  (effect, file) => Effect.mapError(effect, (cause) => InputResolutionError.make({ path: file, cause }))
)

/** One of the files to check, with what it holds on disk. */
export const read = Effect.fn("Input.read")(
  function* (file: WorkspacePath) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const content = yield* fs.readFileString(path.join(root, file))
    return yield* pipe({ path: file, content }, S.decodeEffect(Input))
  },
  (effect, file) => Effect.mapError(effect, (cause) => InputResolutionError.make({ path: file, cause }))
)
