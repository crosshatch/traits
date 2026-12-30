import * as Os from "node:os"

import * as Cause from "effect/Cause"
import * as Config from "effect/Config"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as UserDirectories from "effect/persistence/UserDirectories"
import * as Struct from "effect/Struct"

import * as TruthyConfig from "./util/TruthyConfig.ts"

export class TraitsEnv extends Context.Service<
  TraitsEnv,
  {
    /** Whether Traits is running in continuous integration, where it never prompts. Set by CI. */
    readonly ci: boolean
    /** Whether the user has asked not to be tracked, which turns telemetry off whatever is saved. Set by DO_NOT_TRACK. */
    readonly doNotTrack: boolean
    /** Whether telemetry is printed instead of sent. Set by TRAITS_TELEMETRY_DEBUG. */
    readonly telemetryDebug: boolean
    /** The user's home directory, from the environment, else the operating system, else the temporary directory. */
    readonly homeDirectory: string
    /** Which of those the home directory is. */
    readonly homeSource: "environment" | "system" | "temporary"
    /** Where the telemetry settings are kept: in the directory the platform gives Traits for its configuration. */
    readonly telemetrySettingsPath: string
  }
>()("traits/TraitsEnv") {}

export const layer = Layer.effect(
  TraitsEnv,
  Effect.gen(function* () {
    const path = yield* Path.Path
    const directories = yield* UserDirectories.UserDirectories
    const { homeSource, homeDirectory } = yield* directories.home.pipe(
      Effect.map((homeDirectory) => ({ homeSource: "environment" as const, homeDirectory })),
      Effect.catchReason("PlatformError", "NotFound", () =>
        Effect.try({ try: () => Os.homedir(), catch: () => new Cause.NoSuchElementError() }).pipe(
          Effect.map((homeDirectory) => ({ homeSource: "system" as const, homeDirectory }))
        )
      ),
      Effect.orElseSucceed(() => ({ homeSource: "temporary" as const, homeDirectory: Os.tmpdir() }))
    )
    const provider = yield* ConfigProvider.ConfigProvider
    const home = ConfigProvider.fromUnknown({ HOME: homeDirectory, USERPROFILE: homeDirectory })
    const directory = yield* directories.config("traits").pipe(
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.orElse(provider, home)),
      Effect.orElseSucceed(() => path.join(homeDirectory, "traits"))
    )
    return yield* Config.all({
      ci: TruthyConfig.make("CI"),
      doNotTrack: TruthyConfig.make("DO_NOT_TRACK"),
      telemetryDebug: TruthyConfig.make("TRAITS_TELEMETRY_DEBUG")
    }).pipe(
      Effect.map(
        Struct.assign({ homeSource, homeDirectory, telemetrySettingsPath: path.join(directory, "telemetry.json") })
      )
    )
  })
)
