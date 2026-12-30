import * as Array from "effect/Array"
import * as Config from "effect/Config"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as String from "effect/String"

/** The executable file that spawning the command from the directory would run, found on the process PATH unless the command names a directory. */
export const which = Effect.fn("which")(function* (command: string, cwd: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const windows = path.sep === "\\"
  const search = yield* Config.String("PATH").pipe(
    Config.orElse(() => Config.String("Path")),
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv()),
    Effect.orElseSucceed(() => "/usr/bin:/bin")
  )
  const directories = (windows ? /[/\\]/u : /\//u).test(command) ? [""] : String.split(search, windows ? ";" : ":")
  const extensions = windows ? ["", ".exe", ".com"] : [""]
  const candidates = Array.flatMap(directories, (directory) =>
    Array.map(extensions, (extension) => path.resolve(cwd, directory, command + extension))
  )
  return yield* Effect.findFirst(candidates, (candidate) =>
    fs.stat(candidate).pipe(
      Effect.map(
        (stat) => stat.type === "File" && (windows || /[1357]/u.test(String.takeRight(stat.mode.toString(8), 3)))
      ),
      Effect.orElseSucceed(() => false)
    )
  )
})
