import { Array, Console, Effect, Option, Path } from "effect"
import { Command, Flag } from "effect/cli"

import { LocalPaths } from "../../local/LocalPaths.ts"
import * as LocalTraitFile from "../../local/LocalTraitFile.ts"
import * as LegacyTraitFile from "../../Trait/LegacyTraitFile.ts"
import * as TraitFile from "../../Trait/TraitFile.ts"
import * as Fs from "../../util/Fs.ts"
import { CommandFailed, exitWith } from "../CommandExit.ts"

/** The text a trait file is to have in the current format, or none when it already is in it. A file in neither format fails as reading it would. */
const migrateFile = Effect.fnUntraced(function* (file: LocalTraitFile.LocalTraitFile) {
  const migrated = yield* LegacyTraitFile.migrate(file.text)
  if (Option.isNone(migrated)) {
    yield* LocalTraitFile.parse(file)
    return Option.none<string>()
  }
  const text = TraitFile.serialize(migrated.value)
  // Reading the new text back checks it as a run would, including that the trait's name is still its file's.
  yield* LocalTraitFile.parse({ name: file.name, text })
  return Option.some(text)
})

/** A count of trait files, with the noun that agrees with it. */
const traitFiles = (count: number) => `${count} trait ${count === 1 ? "file" : "files"}`

export const migrate = Command.make(
  "migrate",
  {
    dry: Flag.Boolean("dry").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Print which trait files would be migrated, and which could not be, without changing any")
    )
  },
  Effect.fn("migrate")(
    function* ({ dry }) {
      const path = yield* Path.Path
      const paths = yield* LocalPaths
      const files = yield* LocalTraitFile.ls(paths.directory)
      const [outcomes, failures] = yield* Effect.partition(files, (file) =>
        migrateFile(file).pipe(
          Effect.mapBoth({
            onSuccess: (text) => ({ file, text }),
            onFailure: (error) => `${LocalTraitFile.fileName(file.name)}: ${error.message}`
          })
        )
      )
      const migrations = Array.flatMap(outcomes, ({ file, text }) =>
        Array.map(Option.toArray(text), (text) => ({ file, text }))
      )
      if (!dry) {
        yield* Effect.forEach(
          migrations,
          ({ file, text }) => Fs.write(path.join(paths.directory, LocalTraitFile.fileName(file.name)), text),
          { concurrency: 1, discard: true }
        )
      }
      const lines = [
        ...(Array.isReadonlyArrayNonEmpty(migrations)
          ? [
              `${dry ? "Would migrate" : "Migrated"} ${traitFiles(migrations.length)} to the current format:`,
              ...Array.map(migrations, ({ file }) => `  ${LocalTraitFile.fileName(file.name)}`)
            ]
          : []),
        ...(Array.isReadonlyArrayNonEmpty(failures)
          ? [`Could not migrate ${traitFiles(failures.length)}:`, ...Array.map(failures, (failure) => `  ${failure}`)]
          : []),
        `${traitFiles(outcomes.length - migrations.length)} already in the current format.`
      ]
      yield* Console.log(Array.join(lines, "\n"))
      if (Array.isReadonlyArrayNonEmpty(failures)) {
        return yield* exitWith(1)
      }
    },
    // A trait file that could not be read or written ends the command as one that could not do its work.
    (effect) => effect.pipe(Effect.catchTag("PlatformError", (error) => CommandFailed.make({ reason: error.message })))
  )
).pipe(
  Command.withDescription(
    "Rewrite the workspace's trait files written for traits 0.5 and earlier in the current format, without changing their wording: requirement becomes assertion, and applicability is added to the end of the assertion. Files already in the current format are left as they are. --dry prints what would change without changing it. Exits with 1 when a file could not be migrated, such as one with a field too long for the current format, which is left as it was."
  )
)
