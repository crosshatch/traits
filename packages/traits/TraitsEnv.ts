import * as Os from "node:os"

import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import * as Config from "effect/Config"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as UserDirectories from "effect/persistence/UserDirectories"
import * as Struct from "effect/Struct"

import * as CiConfig from "./util/CiConfig.ts"
import * as TruthyConfig from "./util/TruthyConfig.ts"

export class TraitsEnv extends Context.Service<
  TraitsEnv,
  {
    /** Whether Traits is running in continuous integration, where it never prompts. Set by CI, else by the variables of services that do not set it. */
    readonly ci: boolean
    /** The cloud sandbox Traits is running in, `other` for one that only says it is a sandbox, or undefined when none is recognized. Set by the variables those sandboxes set. */
    readonly sandbox: "claude-code" | "e2b" | "modal" | "other" | undefined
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

/** Looks only for sandboxes in the cloud, which start with a new home directory. One that confines commands on the user's own machine keeps theirs. The first match wins, so the variable that names no sandbox comes last. */
const sandbox = Config.all({
  "claude-code": TruthyConfig.make("CLAUDE_CODE_REMOTE"),
  e2b: TruthyConfig.make("E2B_SANDBOX"),
  modal: TruthyConfig.make("MODAL_SANDBOX_ID"),
  other: TruthyConfig.make("IS_SANDBOX")
}).pipe(
  Config.map((present) =>
    pipe(
      Struct.keys(present),
      Array.findFirst((name) => present[name]),
      Option.getOrUndefined
    )
  )
)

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
      ci: CiConfig.ci,
      sandbox,
      doNotTrack: TruthyConfig.make("DO_NOT_TRACK"),
      telemetryDebug: TruthyConfig.make("TRAITS_TELEMETRY_DEBUG")
    }).pipe(
      Effect.map(
        Struct.assign({ homeSource, homeDirectory, telemetrySettingsPath: path.join(directory, "telemetry.json") })
      )
    )
  })
)
