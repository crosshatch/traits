import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as S from "effect/Schema"

import { GitRoot } from "../Git/index.ts"
import { WorkspaceDirectory, WorkspacePath } from "../schema/index.ts"
import * as PathUtil from "../util/PathUtil.ts"

/** A path a terminal gives relative to the current directory, as a slash-separated path relative to the workspace root. The root itself is the empty string. */
export const fromCurrentDirectory = Effect.fnUntraced(function* (given: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const { root } = yield* GitRoot
  return yield* fs
    .realPath(path.resolve())
    .pipe(Effect.map((current) => pipe({ from: root, to: path.resolve(current, given) }, PathUtil.relative(path))))
})

/** A directory a terminal gives relative to the current directory, as a workspace directory. */
export const directory = Effect.fnUntraced(function* (given: string) {
  const relative = yield* fromCurrentDirectory(given)
  return yield* pipe(relative === "" ? "." : relative, S.decodeEffect(WorkspaceDirectory))
})

/** A file a terminal gives relative to the current directory, as a workspace path. */
export const file = Effect.fnUntraced(function* (given: string) {
  const relative = yield* fromCurrentDirectory(given)
  return yield* pipe(relative, S.decodeEffect(WorkspacePath))
})
