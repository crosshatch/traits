import { Array, Config, ConfigProvider, Effect, FileSystem, Path, String } from "effect"

/**
 * The file that spawning the command from the directory would run: the command itself when it names a directory,
 * otherwise its first match on the process PATH. None when there is no such executable file.
 */
export const which = Effect.fn("which")(function* (command: string, cwd: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const windows = path.sep === "\\"
  const search = yield* Config.String("PATH").pipe(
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
        ({ type, mode }) => type === "File" && (windows || /[1357]/u.test(String.takeRight(mode.toString(8), 3)))
      ),
      Effect.orElseSucceed(() => false)
    )
  )
})
