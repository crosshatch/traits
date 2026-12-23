import { Array, Config, Console, Effect, FileSystem, Option, Path } from "effect"
import { CliError, Command } from "effect/cli"
import { ChildProcess } from "effect/process"
import { TraitsConfig } from "traits/TraitsConfig/index.ts"
import * as JsonSchema from "traits/util/JsonSchema.ts"
import * as ProcessUtil from "traits/util/ProcessUtil.ts"
import { format } from "vite-plus/fmt"

import config from "../vite.config.ts"
import { store } from "./store.ts"

export const codegen = Command.make("codegen").pipe(
  Command.withDescription(
    "Generate the Traits JSON Schema, hosted migrations and Worker release history. In CI, write nothing and fail unless the file already holds it."
  ),
  Command.withHandler(
    Effect.fn("tasks.codegen")(function* () {
      const ci = yield* Config.Boolean("CI").pipe(Config.withDefault(false))
      yield* store(ci)
      const pushTo = yield* Config.NonEmptyString("PUSH_TO").pipe(Config.option)
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const dest = path.resolve("packages/traits/traits.schema.json")
      const jsonSchema = JsonSchema.make(TraitsConfig, "Traits configuration")
      const formatted = yield* Effect.promise(() => format(dest, jsonSchema, config.fmt))
      if (Array.isReadonlyArrayNonEmpty(formatted.errors)) {
        return yield* CliError.UserError.make({ cause: `Failed to format "${dest}"` })
      }
      if (ci) {
        const written = yield* fs
          .readFileString(dest)
          .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
        if (written !== formatted.code) {
          if (Option.isSome(pushTo)) {
            yield* fs.writeFileString(dest, formatted.code)
            yield* Effect.forEach(
              [
                ["add", dest],
                ["commit", "-m", "Update traits.schema.json"],
                ["push", "origin", `HEAD:refs/heads/${pushTo.value}`]
              ],
              (args) => ChildProcess.make("git", args).pipe(ProcessUtil.run, ProcessUtil.checked),
              { concurrency: 1, discard: true }
            )
            return yield* CliError.UserError.make({
              cause: `"${dest}" was out of date. Pushed the generated schema to ${pushTo.value}.`
            })
          }
          return yield* CliError.UserError.make({
            cause: `"${dest}" is out of date. Run \`pnpm tasks codegen\` and commit the result.`
          })
        }
        return yield* Console.log(`"${dest}" is up to date`)
      }
      yield* fs.writeFileString(dest, formatted.code)
      yield* Console.log(`Wrote "${dest}"`)
    })
  )
)
