import { Array, Config, Console, Effect, FileSystem, JsonSchema, Option, Path, Schema as S } from "effect"
import { CliError, Command } from "effect/cli"
import * as GitRun from "traits/Git/GitRun.ts"
import { TraitsConfig } from "traits/TraitsConfig/index.ts"
import { format } from "vite-plus/fmt"

import config from "../vite.config.ts"

export const codegen = Command.make("codegen").pipe(
  Command.withDescription(
    "Generate the JSON Schema that a traits.json names in its $schema field. In CI, write nothing and fail unless the file already holds it."
  ),
  Command.withHandler(
    Effect.fn("tasks.codegen")(function* () {
      const ci = yield* Config.Boolean("CI").pipe(Config.withDefault(false))
      const pushTo = yield* Config.NonEmptyString("PUSH_TO").pipe(Config.option)
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const document = TraitsConfig.pipe(S.toJsonSchemaDocument, JsonSchema.toDocumentDraft07)
      const dest = path.resolve("packages/traits/traits.schema.json")
      const json = yield* S.encodeEffect(S.fromJsonString(S.Unknown, { space: 2 }))({
        $schema: JsonSchema.META_SCHEMA_URI_DRAFT_07,
        title: "Traits configuration",
        ...document.schema,
        definitions: document.definitions
      })
      const formatted = yield* Effect.promise(() => format(dest, json, config.fmt))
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
              GitRun.run,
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
