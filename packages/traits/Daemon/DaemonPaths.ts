import * as Os from "node:os"

import { Config, Context, Effect, FileSystem, Layer, Option, Path } from "effect"

/** Where the user's one daemon is found, and where it writes its output. */
export class DaemonPaths extends Context.Service<
  DaemonPaths,
  {
    /**
     * The address the daemon listens at: a Unix socket, or a named pipe on Windows. Every client finds the daemon here,
     * and only one process can listen here at a time.
     */
    readonly address: string
    /** The file a detached daemon writes its output to. */
    readonly log: string
  }
>()("traits/Daemon/DaemonPaths") {}

const optionalEnv = (name: string) => Config.String(name).pipe(Config.option)

/**
 * The user's daemon paths, in a directory only they can read: `TRAITS_DAEMON_DIRECTORY` when it is set, or else the
 * platform's place for an application's state.
 */
export const layer = Layer.effect(
  DaemonPaths,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const home = Os.homedir()
    const override = yield* optionalEnv("TRAITS_DAEMON_DIRECTORY")
    const localAppData = yield* optionalEnv("LOCALAPPDATA")
    const stateHome = yield* optionalEnv("XDG_STATE_HOME")

    const platformDirectory =
      process.platform === "darwin"
        ? path.join(home, "Library", "Application Support")
        : process.platform === "win32"
          ? Option.getOrElse(localAppData, () => path.join(home, "AppData", "Local"))
          : Option.getOrElse(stateHome, () => path.join(home, ".local", "state"))
    const directory = Option.match(override, {
      onSome: (directory) => path.resolve(directory),
      onNone: () => path.join(platformDirectory, "traits")
    })

    // Only the user may reach the socket, so no other user on the machine can talk to their daemon.
    yield* fs.makeDirectory(directory, { recursive: true, mode: 0o700 })

    return {
      // Windows names pipes like paths under \\?\pipe, which keeps them per user by naming the user's own directory.
      address:
        process.platform === "win32"
          ? path.join("\\\\?\\pipe", directory, "daemon")
          : path.join(directory, "daemon.sock"),
      log: path.join(directory, "daemon.log")
    }
  })
)
