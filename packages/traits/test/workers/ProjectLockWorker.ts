import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Console, Effect, Layer, Schema as S } from "effect"

import * as Database from "../../Database/index.ts"
import { GitRoot } from "../../Git/GitRoot.ts"
import * as ProjectLock from "../../ProjectLock/index.ts"

const directory = process.cwd()
const hold = ProjectLock.withLock("work")
const programs = {
  increment: ProjectLock.updateFile(
    directory,
    "count"
  )((content) => Effect.succeed(String(Number(content ?? "0") + 1)).pipe(Effect.delay("2 millis"))).pipe(
    Effect.replicateEffect(25, { discard: true })
  ),
  hang: hold(Console.log("holding").pipe(Effect.andThen(Effect.never))),
  take: hold(Console.log("took"))
}

S.decodeUnknownEffect(S.Literals(["increment", "hang", "take"]))(process.argv[2]).pipe(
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
