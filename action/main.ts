import { NodeRuntime, NodeServices } from "@effect/platform-node"
import {
  Array,
  Bytes,
  Config,
  Console,
  Effect,
  FileSystem,
  flow,
  Option,
  Path,
  pipe,
  Schema as S,
  String
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Database from "traits/Database/index.ts"
import * as Local from "traits/Local/index.ts"
import * as TraitsConfig from "traits/TraitsConfig/index.ts"
import * as AtomicFile from "traits/util/AtomicFile.ts"
import * as JsonString from "traits/util/JsonString.ts"

const stat = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
})

const identical = Effect.fnUntraced(function* (source: string, target: string) {
  const fs = yield* FileSystem.FileSystem
  if ((yield* stat(target))?.type !== "File") {
    return false
  }
  const left = yield* fs.open(source)
  const right = yield* fs.open(target)
  while (true) {
    const a = yield* left.readAlloc(64 * 1024).pipe(Effect.map(Option.getOrUndefined))
    const b = yield* right.readAlloc(64 * 1024).pipe(Effect.map(Option.getOrUndefined))
    if (a === undefined) {
      return b === undefined
    }
    if (b === undefined || !Bytes.Equivalence(a, b)) {
      return false
    }
  }
}, Effect.scoped)

/** Keeps only the assessments of the run's database, without its allowance or spending. */
const save = Effect.fnUntraced(function* ({ run, cache }: { readonly run: string; readonly cache: string }) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const source = path.join(run, Database.filename)
  if ((yield* stat(source))?.type !== "File") {
    return
  }
  const runner = yield* Config.NonEmptyString("RUNNER_TEMP")
  const scratch = yield* fs.makeTempDirectoryScoped({ directory: runner, prefix: AtomicFile.prefix })
  const count = yield* Local.copyAssessments(run).pipe(Effect.provide(Local.LocalDatabase.layerAt(scratch)))
  const snapshot = path.join(scratch, Database.filename)
  if (count === 0 || (yield* identical(snapshot, cache))) {
    return
  }
  yield* fs.makeDirectory(path.dirname(cache), { recursive: true })
  yield* fs.rename(snapshot, cache)
  const output = yield* Config.NonEmptyString("GITHUB_OUTPUT")
  yield* fs.writeFileString(output, "changed=true\n", { flag: "a" })
})

/** Replaces the workspace's agent setting for this run with the preset, its extra arguments and its time limit. */
const overrideAgent = Effect.fnUntraced(function* (preset: string) {
  const fs = yield* FileSystem.FileSystem
  const args = yield* Config.String("AGENT_ARGS").pipe(
    Config.withDefault(""),
    Config.map(flow(String.split("\n"), Array.map(String.trim), Array.filter(String.isNonEmpty)))
  )
  const timeout = yield* Config.String("AGENT_TIMEOUT").pipe(Config.withDefault(""))
  const original = yield* fs.readFileString(TraitsConfig.filename)
  const settings = yield* pipe(original, JsonString.decode(S.JsonObject))
  const override = yield* pipe(
    { ...settings, agent: { preset, args, ...(timeout !== "" && { timeout }) } },
    JsonString.encode(S.JsonObject)
  )
  yield* Effect.addFinalizer(() => fs.writeFileString(TraitsConfig.filename, original).pipe(Effect.orDie))
  yield* fs.writeFileString(TraitsConfig.filename, override)
})

Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const runner = yield* Config.NonEmptyString("RUNNER_TEMP")
  const allowance = yield* Config.String("ALLOWANCE")
  const unpriced = yield* Config.String("UNPRICED").pipe(Config.withDefault("block"))
  const review = yield* Config.Boolean("REVIEW")
  const frozen = yield* Config.Boolean("FROZEN").pipe(Config.withDefault(true))
  const baseline = yield* Config.Boolean("BASELINE").pipe(Config.withDefault(false))
  const agent = yield* Config.String("AGENT").pipe(Config.withDefault(""))
  const cache = yield* Config.Boolean("CACHE")
  const restored = yield* Config.Boolean("RESTORED")
  const file = yield* stat(TraitsConfig.filename)
  if (file?.type !== "File") {
    process.exitCode = 1
    return yield* Console.error(
      `::error::Expected ${file === undefined ? `${TraitsConfig.filename} at the repository root.` : `a regular file at ${TraitsConfig.filename}`}`
    )
  }
  const cached = path.join(runner, "traits", "cache", Database.filename)
  if ((yield* stat(Database.filename)) === undefined) {
    for (const suffix of ["", "-journal", "-shm", "-wal"]) {
      const name = Database.filename + suffix
      if ((yield* stat(name)) === undefined) {
        yield* Effect.addFinalizer(() => fs.remove(name, { force: true }).pipe(Effect.orDie))
      }
    }
    if (cache && restored) {
      yield* fs.copyFile(cached, Database.filename)
    }
  }
  const directory = yield* fs.makeTempDirectoryScoped({ directory: runner, prefix: AtomicFile.prefix })
  yield* Local.copyAssessments(path.resolve()).pipe(Effect.provide(Local.LocalDatabase.layerAt(directory)))
  if (agent !== "") {
    yield* overrideAgent(agent)
  }
  const cli = yield* path.fromFileUrl(new URL(import.meta.resolve("traits/Cli/main.ts")))
  const args = baseline ? [cli, "baseline"] : [cli, "check", "--allowance", allowance, "--unpriced", unpriced]
  if (review && !baseline) {
    args.push("--review")
  }
  if (frozen && !baseline) {
    args.push("--frozen")
  }
  const status = yield* spawner.exitCode(
    ChildProcess.make(process.execPath, args, {
      extendEnv: true,
      env: { TRAITS_DATABASE_DIR: directory },
      stdin: "inherit",
      stdout: "inherit",
      stderr: 1
    })
  )
  // Even a run that reports suspicions or stops early can produce reusable decisions.
  if (cache) {
    yield* save({ run: directory, cache: cached })
  }
  process.exitCode = status
}).pipe(Effect.scoped, Effect.provide(NodeServices.layer), NodeRuntime.runMain)
