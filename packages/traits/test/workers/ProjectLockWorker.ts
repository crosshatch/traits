import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Console, Effect, Layer, pipe, Schema as S } from "effect"

import * as Database from "../../Database/index.ts"
import { GitRoot } from "../../Git/GitRoot.ts"
import * as ProjectLock from "../../ProjectLock/index.ts"

const directory = process.cwd()
const hold = ProjectLock.withLock("work")
const programs = {
  increment: pipe(
    (content: string | undefined) => Effect.succeed(String(Number(content ?? "0") + 1)).pipe(Effect.delay("2 millis")),
    ProjectLock.updateFile(directory, "count"),
    Effect.replicateEffect(25, { discard: true })
  ),
  hang: hold(Console.log("holding").pipe(Effect.andThen(Effect.never))),
  take: hold(Console.log("took"))
}

pipe(
  process.argv[2],
  S.decodeUnknownEffect(S.Literals(["increment", "hang", "take"])),
  Effect.flatMap((mode) => programs[mode]),
  Effect.provide(
    ProjectLock.layer.pipe(
      Layer.provideMerge(Database.layer),
      Layer.provide(Layer.succeed(GitRoot, { root: directory, main: undefined })),
      Layer.provideMerge(NodeServices.layer)
    )
  ),
  NodeRuntime.runMain
)
