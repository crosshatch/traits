import { Effect, FileSystem, Layer, Path, pipe, Record, Schema as S } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import * as GitRun from "../Git/GitRun.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"

export const write = Effect.fnUntraced(function* (root: string, file: string, content: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  yield* fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true })
  yield* fs.writeFileString(path.join(root, file), content)
})

/** A temporary Git repository holding the files given, keyed by path. */
export const make = Effect.fnUntraced(function* (files: Record<string, string>) {
  const fs = yield* FileSystem.FileSystem
  const root = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
  yield* GitRun.run(["-C", root, "init", "--quiet"])
  yield* Effect.forEach(Record.toEntries(files), ([file, content]) => write(root, file, content), {
    concurrency: 1,
    discard: true
  })
  return root
})

/** The Git root and a configuration with the selection settings given. */
export const layer = (root: string, selection: Partial<typeof TraitsConfig.TraitsConfig.Encoded> = {}) =>
  Layer.mergeAll(
    Layer.succeed(GitRoot, { root, main: undefined }),
    Layer.effect(
      TraitsConfig.CurrentTraitsConfig,
      pipe(
        { models: { decision: "openai/gpt" }, ...selection },
        S.decodeEffect(TraitsConfig.TraitsConfig),
        Effect.orDie
      )
    )
  )
