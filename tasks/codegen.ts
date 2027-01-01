import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import * as Command from "effect/cli/Command"
import * as Config from "effect/Config"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as Yaml from "effect/encoding/Yaml"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"
import * as String from "effect/String"
import { compileMigrations, Migration } from "traits/Database/index.ts"
import { TraitsConfig } from "traits/TraitsConfig/index.ts"
import * as JsonSchema from "traits/util/JsonSchema.ts"
import * as JsonString from "traits/util/JsonString.ts"
import * as ProcessUtil from "traits/util/ProcessUtil.ts"
import { sqlStatements } from "traits/util/sqlStatements.ts"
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
      const reylo = path.resolve("packages/traits/reylo")
      const files = yield* Effect.forEach(
        [
          {
            dest: path.resolve("packages/traits/traits.schema.json"),
            content: JsonSchema.make(TraitsConfig, "Traits configuration")
          },
          {
            // The command applies migrations through its own client, which runs one statement at a time.
            dest: path.resolve("packages/traits/Database/migrations.json"),
            content: fs.readFileString(path.join(reylo, "reylo.lock")).pipe(
              Effect.flatMap((lock) => Effect.fromResult(Yaml.parse(lock))),
              Effect.flatMap(S.decodeUnknownEffect(S.Struct({ migrations: S.Array(S.Struct({ name: S.String })) }))),
              Effect.flatMap(({ migrations }) =>
                Effect.forEach(
                  migrations,
                  ({ name }) =>
                    fs
                      .readFileString(path.join(reylo, "migrations", name))
                      .pipe(Effect.map((sql) => ({ name, statements: sqlStatements(sql) }))),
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
      if (ci && pushTo !== undefined) {
        const head = yield* ChildProcess.make("git", ["rev-parse", "HEAD"]).pipe(ProcessUtil.run, ProcessUtil.checked)
        const body = yield* JsonString.encode(S.Json)({
          query:
            "mutation ($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }",
          variables: {
            input: {
              branch: {
                branchName: pushTo,
                repositoryNameWithOwner: yield* Config.NonEmptyString("GITHUB_REPOSITORY")
              },
              expectedHeadOid: String.trim(head),
              fileChanges: {
                additions: Array.map(outdated, (file) => ({
                  path: path.relative(path.resolve(), file.dest),
                  contents: new TextEncoder().encode(file.code).toBase64()
                }))
              },
              message: { headline: "Update generated files" }
            }
          }
        })
        yield* ChildProcess.make("gh", ["api", "graphql", "--input", "-"], {
          stdin: Stream.make(new TextEncoder().encode(body))
        }).pipe(ProcessUtil.run, ProcessUtil.checked)
        return yield* CliError.UserError.make({
          cause: `Out of date: ${listed}. Pushed the generated files to ${pushTo}.`
        })
      }
      yield* Effect.forEach(outdated, (file) => fs.writeFileString(file.dest, file.code), {
        concurrency: 1,
        discard: true
      })
      yield* Console.log(`Wrote ${listed}`)
    })
  )
)
