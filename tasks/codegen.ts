import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import * as Command from "effect/cli/Command"
import * as Config from "effect/Config"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as S from "effect/Schema"
import * as String from "effect/String"
import { compileMigrations, Migration } from "traits/Database/index.ts"
import { TraitsConfig } from "traits/TraitsConfig/index.ts"
import * as JsonSchema from "traits/util/JsonSchema.ts"
import * as JsonString from "traits/util/JsonString.ts"
import * as ProcessUtil from "traits/util/ProcessUtil.ts"
import { format } from "vite-plus/fmt"

import config from "../vite.config.ts"

export const codegen = Command.make("codegen").pipe(
  Command.withDescription(
    "Generate the JSON Schema that a traits.json names in its $schema field, and the database migrations that Traits applies. In CI, write nothing and fail unless the files already hold them."
  ),
  Command.withHandler(
    Effect.fn("tasks.codegen")(function* () {
      const ci = yield* Config.Boolean("CI").pipe(Config.withDefault(false))
      const pushTo = yield* Config.NonEmptyString("PUSH_TO").pipe(Config.option, Config.map(Option.getOrUndefined))
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const migrations = path.resolve("packages/traits/Database/migrations")
      const files = yield* Effect.forEach(
        [
          {
            dest: path.resolve("packages/traits/traits.schema.json"),
            content: JsonSchema.make(TraitsConfig, "Traits configuration")
          },
          {
            // The compiler copies imported JSON to the published package, but not the SQL files that drizzle-kit writes.
            dest: path.resolve("packages/traits/Database/migrations.json"),
            content: fs.readDirectory(migrations).pipe(
              Effect.map(Array.sort(Order.String)),
              Effect.flatMap(
                Effect.forEach(
                  (name) =>
                    fs.readFileString(path.join(migrations, name, "migration.sql")).pipe(
                      Effect.map((sql) => ({
                        name,
                        statements: Array.map(String.split(sql, "--> statement-breakpoint"), String.trim)
                      }))
                    ),
                  { concurrency: "unbounded" }
                )
              ),
              Effect.flatMap(compileMigrations),
              Effect.flatMap(JsonString.encode(S.Array(Migration)))
            )
          }
        ],
        Effect.fnUntraced(function* (file) {
          const { dest } = file
          const source = yield* file.content
          const { code, errors } = yield* Effect.promise(() => format(dest, source, config.fmt))
          if (Array.isReadonlyArrayNonEmpty(errors)) {
            return yield* CliError.UserError.make({ cause: `Failed to format "${dest}"` })
          }
          return yield* fs.readFileString(dest).pipe(
            Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined),
            Effect.map((written) => ({ dest, code, current: written === code }))
          )
        }),
        { concurrency: "unbounded" }
      )
      const outdated = Array.filter(files, (file) => !file.current)
      if (!Array.isReadonlyArrayNonEmpty(outdated)) {
        return yield* Console.log("Generated files are up to date")
      }
      const paths = Array.map(outdated, (file) => file.dest)
      const listed = Array.join(paths, ", ")
      if (ci && pushTo === undefined) {
        return yield* CliError.UserError.make({
          cause: `Out of date: ${listed}. Run \`pnpm tasks codegen\` and commit the result.`
        })
      }
      yield* Effect.forEach(outdated, (file) => fs.writeFileString(file.dest, file.code), {
        concurrency: 1,
        discard: true
      })
      if (ci) {
        yield* Effect.forEach(
          [
            ["add", ...paths],
            ["commit", "-m", "Update generated files"],
            ["push", "origin", `HEAD:refs/heads/${pushTo}`]
          ],
          (args) => ChildProcess.make("git", args).pipe(ProcessUtil.run, ProcessUtil.checked),
          { concurrency: 1, discard: true }
        )
        return yield* CliError.UserError.make({
          cause: `Out of date: ${listed}. Pushed the generated files to ${pushTo}.`
        })
      }
      yield* Console.log(`Wrote ${listed}`)
    })
  )
)
