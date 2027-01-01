import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import type * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import type * as Path from "effect/Path"
import type * as PlatformError from "effect/PlatformError"
import * as S from "effect/Schema"

import type { DatabaseError } from "../../Database/index.ts"
import { GitRoot } from "../../Git/index.ts"
import { LocalDatabase } from "../../Local/index.ts"
import * as ProjectLock from "../../ProjectLock/index.ts"
import * as TestUserDirectories from "../TestUserDirectories.ts"

const directory = process.cwd()
const hold = ProjectLock.withLock("work")

type Program = typeof Program.Type
const Program = S.Literals(["increment", "hang", "take"])

const programs = {
  increment: pipe(
    (content: string | undefined) => Effect.succeed(String(Number(content ?? "0") + 1)).pipe(Effect.delay("2 millis")),
    ProjectLock.updateFile(directory, "count"),
    Effect.replicateEffect(25, { discard: true })
  ),
  hang: hold(Console.log("holding").pipe(Effect.andThen(Effect.never))),
  take: hold(Console.log("took"))
} satisfies Record<
  Program,
  Effect.Effect<
    void,
    DatabaseError | PlatformError.PlatformError,
    ProjectLock.ProjectLock | FileSystem.FileSystem | Path.Path
  >
>

pipe(
  process.argv[2],
  S.decodeUnknownEffect(Program),
  Effect.flatMap((mode) => programs[mode]),
  Effect.provide(
    ProjectLock.layer.pipe(
      Layer.provideMerge(LocalDatabase.layerFromGitRoot),
      Layer.provide([Layer.succeed(GitRoot, { root: directory, main: undefined }), TestUserDirectories.layer]),
      Layer.provideMerge(NodeServices.layer)
    )
  ),
  NodeRuntime.runMain
)
