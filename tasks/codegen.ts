import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import * as Command from "effect/cli/Command"
import * as Config from "effect/Config"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import { TraitsConfig } from "traits/TraitsConfig/index.ts"
import * as JsonSchema from "traits/util/JsonSchema.ts"
import * as ProcessUtil from "traits/util/ProcessUtil.ts"
import { format } from "vite-plus/fmt"

import config from "../vite.config.ts"

export const codegen = Command.make("codegen").pipe(
  Command.withDescription(
    "Generate the JSON Schema that a traits.json names in its $schema field. In CI, write nothing and fail unless the file already holds it."
  ),
  Command.withHandler(
    Effect.fn("tasks.codegen")(function* () {
      const ci = yield* Config.Boolean("CI").pipe(Config.withDefault(false))
      const pushTo = yield* Config.NonEmptyString("PUSH_TO").pipe(Config.option, Config.map(Option.getOrUndefined))
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const dest = path.resolve("packages/traits/traits.schema.json")
      const jsonSchema = yield* JsonSchema.make(TraitsConfig, "Traits configuration")
      const { code, errors } = yield* Effect.promise(() => format(dest, jsonSchema, config.fmt))
      if (Array.isReadonlyArrayNonEmpty(errors)) {
        return yield* CliError.UserError.make({ cause: `Failed to format "${dest}"` })
      }
      if (ci) {
        const written = yield* fs
          .readFileString(dest)
          .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
        if (written !== code) {
          if (pushTo !== undefined) {
            yield* fs.writeFileString(dest, code)
            yield* Effect.forEach(
              [
                ["add", dest],
                ["commit", "-m", "Update traits.schema.json"],
                ["push", "origin", `HEAD:refs/heads/${pushTo}`]
              ],
              (args) => ChildProcess.make("git", args).pipe(ProcessUtil.run, ProcessUtil.checked),
              { concurrency: 1, discard: true }
            )
            return yield* CliError.UserError.make({
              cause: `"${dest}" was out of date. Pushed the generated schema to ${pushTo}.`
            })
          }
          return yield* CliError.UserError.make({
            cause: `"${dest}" is out of date. Run \`pnpm tasks codegen\` and commit the result.`
          })
        }
        return yield* Console.log(`"${dest}" is up to date`)
      }
      yield* fs.writeFileString(dest, code)
      yield* Console.log(`Wrote "${dest}"`)
    })
  )
)
