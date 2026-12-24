import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Bytes, Config, Console, Effect, FileSystem, Option, Path, pipe, Schema as S } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Database from "traits/Database/index.ts"
import * as Local from "traits/Local/index.ts"
import { T } from "traits/Tables/index.ts"
import * as TraitsConfig from "traits/TraitsConfig/index.ts"
import * as AtomicFile from "traits/util/AtomicFile.ts"
import * as JsonString from "traits/util/JsonString.ts"

const stat = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
})

const identical = Effect.fnUntraced(function* (source: string, target: string) {
  const fs = yield* FileSystem.FileSystem
  if ((yield* stat(target))?.type !== "File") return false
  const left = yield* fs.open(source)
  const right = yield* fs.open(target)
  while (true) {
    const a = yield* left.readAlloc(64 * 1024)
    const b = yield* right.readAlloc(64 * 1024)
    if (Option.isNone(a)) return Option.isNone(b)
    if (Option.isNone(b) || !Bytes.Equivalence(a.value, b.value)) return false
  }
}, Effect.scoped)

/** Keeps only the assessments of the run's database, without its allowance or spending. */
const save = Effect.fnUntraced(function* ({ run, cache }: { readonly run: string; readonly cache: string }) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const source = path.join(run, Database.filename)
  if ((yield* stat(source))?.type !== "File") return
  const runner = yield* Config.NonEmptyString("RUNNER_TEMP")
  const scratch = yield* fs.makeTempDirectoryScoped({ directory: runner, prefix: AtomicFile.prefix })
  const count = yield* Local.copyAssessments(source).pipe(
    Effect.andThen(Database.Database.use((db) => db.$count(T.assessments))),
    Effect.provide(Local.LocalDatabase.layerAt(scratch))
  )
  const snapshot = path.join(scratch, Database.filename)
  if (count === 0 || (yield* identical(snapshot, cache))) return
  yield* fs.makeDirectory(path.dirname(cache), { recursive: true })
  yield* fs.rename(snapshot, cache)
  const output = yield* Config.NonEmptyString("GITHUB_OUTPUT")
  yield* fs.writeFileString(output, "changed=true\n", { flag: "a" })
})

const configureAgent = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const runner = yield* Config.NonEmptyString("RUNNER_TEMP")
  const model = yield* Config.String("AGENT_MODEL").pipe(Config.withDefault(""))
  const current = yield* Config.String("PATH")
  const delimiter = path.sep === "\\" ? ";" : ":"
  const original = yield* fs.readFileString(TraitsConfig.filename)
  const settings = yield* pipe(original, JsonString.decode(S.JsonObject))
  const override = yield* JsonString.stringifyUnknownEffect({
    ...settings,
    agent: { command: "opencode", args: ["run", "--standalone", "--agent", "plan"], timeout: "5 minutes" }
  })
  yield* Effect.addFinalizer(() => fs.writeFileString(TraitsConfig.filename, original).pipe(Effect.orDie))
  yield* fs.writeFileString(TraitsConfig.filename, override)
  const content = yield* JsonString.stringifyUnknownEffect({
    model: `openrouter/${model === "" ? "anthropic/claude-sonnet-5.6" : model}`,
    permission: { "*": "deny", read: "allow", glob: "allow", grep: "allow" }
  })
  return {
    PATH: path.join(runner, "traits-agent", "node_modules", ".bin") + delimiter + current,
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
    OPENCODE_CONFIG_CONTENT: content
  }
})

Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const runner = yield* Config.NonEmptyString("RUNNER_TEMP")
  const allowance = yield* Config.String("ALLOWANCE")
  const unpriced = yield* Config.String("UNPRICED").pipe(Config.withDefault("block"))
  const confirm = yield* Config.Boolean("CONFIRM")
  const model = yield* Config.String("AGENT_MODEL").pipe(Config.withDefault(""))
  const cache = yield* Config.Boolean("CACHE")
  const restored = yield* Config.Boolean("RESTORED")
  const file = yield* stat(TraitsConfig.filename)
  if (file?.type !== "File") {
    process.exitCode = 1
    return yield* Console.error(
      `::error::Expected ${file === undefined ? `${TraitsConfig.filename} at the repository root.` : `a regular file at ${TraitsConfig.filename}`}`
    )
  }
  const useAgent = confirm || model !== ""
  const hasKey = yield* Config.String("OPENROUTER_API_KEY").pipe(
    Config.withDefault(""),
    Config.map((key) => key !== "")
  )
  if (useAgent && !hasKey) {
    process.exitCode = 1
    return yield* Console.error("::error::OpenCode requires an OpenRouter API key")
  }
  const cached = path.join(runner, "traits", "cache", Database.filename)
  if ((yield* stat(Database.filename)) === undefined) {
    for (const suffix of ["", "-journal", "-shm", "-wal"]) {
      const name = Database.filename + suffix
      if ((yield* stat(name)) === undefined) {
        yield* Effect.addFinalizer(() => fs.remove(name, { force: true }).pipe(Effect.orDie))
      }
    }
    if (cache && restored) yield* fs.copyFile(cached, Database.filename)
  }
  const directory = yield* fs.makeTempDirectoryScoped({ directory: runner, prefix: AtomicFile.prefix })
  yield* Local.copyAssessments(path.resolve(Database.filename)).pipe(
    Effect.provide(Local.LocalDatabase.layerAt(directory))
  )
  const env = useAgent ? yield* configureAgent : {}
  const cli = yield* path.fromFileUrl(new URL(import.meta.resolve("traits/Cli/main.ts")))
  const args = [cli, "check", "--allowance", allowance, "--unpriced", unpriced]
  if (confirm) args.push("--after", "confirm")
  const status = yield* spawner.exitCode(
    ChildProcess.make(process.execPath, args, {
      extendEnv: true,
      env: { ...env, TRAITS_DATABASE_DIR: directory },
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit"
    })
  )
  // Even a run that reports violations or stops early can produce reusable decisions.
  if (cache) yield* save({ run: directory, cache: cached })
  process.exitCode = status
}).pipe(Effect.scoped, Effect.provide(NodeServices.layer), NodeRuntime.runMain)
