import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as UserDirectories from "effect/persistence/UserDirectories"

/** The user's directories as subdirectories of one directory, so that a test writes nothing to the real ones. */
export const make = Effect.fnUntraced(function* (root: string) {
  const path = yield* Path.Path
  const directory = (kind: string) => (app: string) => Effect.succeed(path.join(root, kind, app))
  return UserDirectories.UserDirectories.of({
    [UserDirectories.TypeId]: UserDirectories.TypeId,
    home: Effect.succeed(root),
    config: directory("config"),
    data: directory("data"),
    cache: directory("cache"),
    state: directory("state")
  })
})

/** The user's directories in a temporary directory of the layer's own. */
export const layer = Layer.effect(
  UserDirectories.UserDirectories,
  FileSystem.FileSystem.use((fs) => Effect.flatMap(fs.makeTempDirectoryScoped(), make))
).pipe(Layer.provide(NodeServices.layer))
