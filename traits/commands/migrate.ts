import { Array, Console, Effect, FileSystem, Path, pipe, Runtime, Schema as S, String } from "effect"
import { Command, Flag } from "effect/cli"

import * as AtomicFile from "../_util/AtomicFile.ts"
import * as Migration from "../_util/Migration.ts"
import * as ProjectPaths from "../ProjectPaths.ts"

class MigrationIncompleteError extends S.TaggedError<MigrationIncompleteError>()("MigrationIncompleteError", {
  skipped: S.Int
}) {
  override readonly [Runtime.errorExitCode] = 1
  override readonly [Runtime.errorReported] = false
}

export const migrate = Command.make(
  "migrate",
  {
    dryRun: Flag.Boolean("dry-run").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Report what would change without writing files")
    )
  },
  Effect.fnUntraced(function* ({ dryRun }) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { traitsDirectory } = yield* ProjectPaths.ProjectPaths
    const entries = yield* fs.readDirectory(traitsDirectory)
    const files = pipe(
      entries,
      Array.filter(String.endsWith(".md")),
      Array.sort(String.Order),
      Array.map((name) => path.join(traitsDirectory, name))
    )
    const outcomes = yield* Effect.forEach(files, (file) =>
      Effect.gen(function* () {
        const outcome = yield* fs.readFileString(file).pipe(Effect.flatMap((text) => Migration.migrate(text, file)))
        if (outcome._tag === "Migrated" && !dryRun) {
          const temporary = yield* AtomicFile.stage({
            directory: traitsDirectory,
            filename: path.basename(file),
            contents: outcome.text
          })
          yield* AtomicFile.install(temporary, file, "replace")
        }
        return { file, outcome }
      }).pipe(Effect.scoped)
    )
    const migrated = Array.filter(outcomes, ({ outcome }) => outcome._tag === "Migrated")
    const skipped = Array.filter(outcomes, ({ outcome }) => outcome._tag === "Skipped")
    for (const { file, outcome } of migrated) {
      yield* Console.log(`${dryRun ? "would migrate" : "migrated"} ${path.relative(traitsDirectory, file)}`)
      if (outcome._tag === "Migrated" && outcome.mergedApplicability) {
        yield* Console.log("  applicability was appended to subject; review the wording")
      }
    }
    for (const { file, outcome } of skipped) {
      if (outcome._tag === "Skipped") {
        yield* Console.error(`skipped ${path.relative(traitsDirectory, file)}: ${outcome.reason}`)
      }
    }
    yield* Console.log(
      `${migrated.length} ${dryRun ? "to migrate" : "migrated"}, ${skipped.length} skipped, ${outcomes.length - migrated.length - skipped.length} already current`
    )
    if (Array.isArrayNonEmpty(skipped)) return yield* MigrationIncompleteError.make({ skipped: skipped.length })
  }, Effect.provide(ProjectPaths.layer))
).pipe(
  Command.withDescription(
    "Rewrite trait files from the older requirement/applicability format to subject/assertion; safe to rerun"
  )
)
