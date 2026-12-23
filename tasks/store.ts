import { createHash } from "node:crypto"

import { Array, Console, Effect, FileSystem, Path, pipe, Schema as S, String } from "effect"
import { CliError } from "effect/cli"
import { ChildProcess } from "effect/process"
import * as JsonString from "traits/util/JsonString.ts"
import * as ProcessUtil from "traits/util/ProcessUtil.ts"

const History = S.Array(S.String)

/** Only release changes to the hosted Worker or its SQL require an upgrade. */
export const store = Effect.fn("tasks.store")(function* (ci: boolean) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const cwd = path.resolve("packages/@traits/alchemy")
  const generate = (args: Array<string>) =>
    ChildProcess.make("pnpm", ["exec", "drizzle-kit", "generate", ...args], { cwd, extendEnv: true }).pipe(
      ProcessUtil.run,
      ProcessUtil.checked
    )
  const plan = yield* generate(["--explain", "--output", "json"]).pipe(
    Effect.flatMap(S.decodeEffect(S.fromJsonString(S.Struct({ status: S.String }))))
  )
  if (plan.status !== "no_changes") {
    if (ci)
      return yield* CliError.UserError.make({
        cause: "Missing hosted migration. Run pnpm tasks codegen and commit the generated files."
      })
    const result = yield* generate([])
    yield* Console.log(result)
  }
  const entries = yield* fs.readDirectory(cwd)
  const sql = yield* fs.readDirectory(path.join(cwd, "drizzle"), { recursive: true })
  const files = [
    ...Array.filter(
      entries,
      (name) => String.endsWith(name, ".ts") && name !== "drizzle.config.ts" && name !== "ensureStore.ts"
    ),
    "package.json",
    "../../traits/Database/Batch.ts",
    ...Array.map(Array.filter(sql, String.endsWith(".sql")), (name) => `drizzle/${String.replaceAll(name, "\\", "/")}`)
  ].sort()
  const hash = createHash("sha256")
  for (const file of files) {
    const source = yield* fs.readFileString(path.join(cwd, file))
    hash
      .update(file)
      .update("\0")
      .update(String.replaceAll(source, "\r\n", "\n"))
      .update("\0")
  }
  const revision = hash.digest("hex")
  const dest = path.join(cwd, "releases.json")
  const history = yield* fs.readFileString(dest).pipe(Effect.flatMap(JsonString.decode(History)))
  if (history.at(-1) === revision) return
  if (ci)
    return yield* CliError.UserError.make({
      cause: "The hosted Worker revision is stale. Run pnpm tasks codegen and commit releases.json."
    })
  const content = yield* pipe([...history, revision], JsonString.encode(History))
  yield* fs.writeFileString(dest, `${content}\n`)
  yield* ChildProcess.make("pnpm", ["exec", "vp", "fmt", dest, path.join(cwd, "drizzle")]).pipe(
    ProcessUtil.run,
    ProcessUtil.checked
  )
})
