import { NodeServices } from "@effect/platform-node"
import { expect, layer } from "@effect/vitest"
import { Effect, Exit, FileSystem, Option, Path, pipe, Record, String } from "effect"
import { Command } from "effect/cli"

import { migrate } from "../Cli/commands/migrate.ts"
import * as LegacyTraitFile from "../Trait/LegacyTraitFile.ts"
import * as TraitFile from "../Trait/TraitFile.ts"
import { localPaths } from "./_localWorkspace.ts"

const legacy = String.stripMargin(`---
  |name: typed-prefills
  |subject: Actions that open dialogs with prefilled values.
  |requirement: Correlate each action with the prefill type it accepts.
  |applicability: Actions with shared payloads may share a type.
  |purpose: Catch mismatched payloads before they are lost.
  |prelude:
  |  - "Find the action-to-prefill map."
  |  - "Find where the dialog reads the values."
  |---
  |An example.
  |`)

const migrated = String.stripMargin(`---
  |name: typed-prefills
  |subject: Actions that open dialogs with prefilled values.
  |assertion: |-
  |  Correlate each action with the prefill type it accepts.
  |
  |  Applicability: Actions with shared payloads may share a type.
  |purpose: Catch mismatched payloads before they are lost.
  |prelude:
  |  - Find the action-to-prefill map.
  |  - Find where the dialog reads the values.
  |---
  |
  |An example.
  |`)

const current = "---\nname: current-trait\nassertion: Already current.\npurpose: Why.\n---\n"

const tooLong = `---\nname: too-long\nsubject: Notes.\nrequirement: ${pipe("a", String.repeat(4_001))}\npurpose: Why.\n---\n`

/** Runs `traits migrate` with these arguments against the traits directory. */
const run = (directory: string, ...args: ReadonlyArray<string>) =>
  Command.runWith(migrate, { version: "1.0.0", renderErrors: false })(args).pipe(
    Effect.provide(localPaths(directory)),
    Effect.exit
  )

layer(NodeServices.layer)((it) => {
  it.effect("rewrites an earlier trait file in the current format, with its applicability ending its assertion", () =>
    Effect.gen(function* () {
      const trait = yield* LegacyTraitFile.migrate(legacy)
      expect(Option.map(trait, TraitFile.serialize)).toEqual(Option.some(migrated))
    })
  )

  it.effect("keeps a prelude of one step as one step", () =>
    Effect.gen(function* () {
      const trait = yield* LegacyTraitFile.migrate(
        "---\nname: a-trait\nsubject: Notes.\nrequirement: Do it.\npurpose: Why.\nprelude: Find it.\n---\n"
      )
      expect(trait).toEqual(
        Option.some({ name: "a-trait", subject: "Notes.", assertion: "Do it.", purpose: "Why.", prelude: "Find it." })
      )
    })
  )

  it.effect("migrates earlier files once, leaves current ones alone, and reports those that would not fit", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const files = { "typed-prefills.md": legacy, "current-trait.md": current, "too-long.md": tooLong }
      yield* Effect.forEach(
        Record.toEntries(files),
        ([name, text]) => fs.writeFileString(path.join(directory, name), text),
        { concurrency: 1 }
      )
      const read = Effect.forEach(Record.keys(files), (name) => fs.readFileString(path.join(directory, name)), {
        concurrency: 1
      })

      const dry = yield* run(directory, "--dry")
      const afterDry = yield* read
      expect(Exit.isFailure(dry)).toBe(true)
      expect(afterDry).toEqual([legacy, current, tooLong])

      const first = yield* run(directory)
      const afterFirst = yield* read
      // The file that would not fit is reported, and left as it was.
      expect(Exit.isFailure(first)).toBe(true)
      expect(afterFirst).toEqual([migrated, current, tooLong])

      yield* fs.remove(path.join(directory, "too-long.md"))
      const second = yield* run(directory)
      const afterSecond = yield* fs.readFileString(path.join(directory, "typed-prefills.md"))
      expect(Exit.isSuccess(second)).toBe(true)
      expect(afterSecond).toBe(migrated)
    }).pipe(Effect.scoped)
  )
})
