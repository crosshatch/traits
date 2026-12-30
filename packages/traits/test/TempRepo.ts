import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Record from "effect/Record"
import * as S from "effect/Schema"

import { GitFiles, GitRoot } from "../Git/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"

export const write = Effect.fnUntraced(function* ({
  root,
  file,
  content
}: {
  readonly root: string
  readonly file: string
  readonly content: string
}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  yield* fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true })
  yield* fs.writeFileString(path.join(root, file), content)
})

/** A temporary Git repository holding the files given, keyed by path. */
export const make = Effect.fnUntraced(function* (files: Record<string, string>) {
  const fs = yield* FileSystem.FileSystem
  const root = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
  yield* ChildProcess.make("git", ["-C", root, "init", "--quiet"]).pipe(ProcessUtil.run, ProcessUtil.checked)
  yield* Effect.forEach(Record.toEntries(files), ([file, content]) => write({ root, file, content }), {
    concurrency: 1,
    discard: true
  })
  return root
})

/** The rulings given, as the lock file would hold them. */
export const layerRulings = (rulings: typeof TraitsLock.TraitsLock.Encoded) =>
  Layer.effect(TraitsLock.CurrentTraitsLock, pipe(rulings, S.decodeEffect(TraitsLock.TraitsLock)))

/** The Git root, and what Git lists under it when the layer is built. */
export const layerRoot = (root: string) =>
  GitFiles.layer.pipe(Layer.provideMerge(Layer.succeed(GitRoot, { root, main: undefined })))

/** A configuration with the selection settings given, and no rulings. */
export const layerSelection = (selection: Partial<typeof TraitsConfig.TraitsConfig.Encoded> = {}) =>
  pipe(
    { models: { decision: "openai/gpt" }, ...selection },
    S.decodeEffect(TraitsConfig.TraitsConfig),
    Layer.effect(TraitsConfig.CurrentTraitsConfig),
    Layer.merge(layerRulings({}))
  )

/** The Git root, what Git lists under it when the layer is built, a configuration with the selection settings given, and no rulings. */
export const layer = (root: string, selection?: Partial<typeof TraitsConfig.TraitsConfig.Encoded>) =>
  Layer.merge(layerRoot(root), layerSelection(selection))
