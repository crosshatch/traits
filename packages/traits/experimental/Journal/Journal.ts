import { eq } from "drizzle-orm"
import { pipe } from "effect"
import * as Array from "effect/Array"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as HashMap from "effect/HashMap"
import * as Path from "effect/Path"

import * as Database from "../../Database/index.ts"
import { type AppliedEvolution, RecordedEvolution } from "../../Evolution/Evolution.ts"
import { GitRoot } from "../../Git/index.ts"
import * as ProjectLock from "../../ProjectLock/index.ts"
import { Digest, FilePin, type Input } from "../../schema/index.ts"
import { T } from "../../Tables/index.ts"
import * as JsonString from "../../util/JsonString.ts"
import { JournalEntry } from "./JournalEntry.ts"
import * as Lineage from "./Lineage.ts"

export const filename = "traits.journal"

const appendEvolution = Effect.fn("Journal.appendEvolution")(function* (current: string, change: AppliedEvolution) {
  const lineage = yield* Lineage.fromString(current)
  const records: Array<string> = []
  let versions = lineage.versions
  const recordVersion = Effect.fnUntraced(function* (input: Input) {
    const pin = yield* FilePin.fromInput(input)
    if (HashMap.has(versions, pin)) {
      return pin
    }
    versions = HashMap.set(versions, pin, input.content)
    const record = yield* pipe(
      JournalEntry.cases.Version.make({ pin, content: input.content }),
      JsonString.encode(JournalEntry)
    )
    records.push(record)
    return pin
  })
  const before = yield* Effect.forEach(change.before, recordVersion, { concurrency: 1 })
  const after = yield* Effect.forEach(change.after, recordVersion, { concurrency: 1 })
  const timestamp = yield* DateTime.now
  const evolution = { ...change, before, after, timestamp }
  const id = yield* pipe(evolution, Digest.fromJson(RecordedEvolution))
  if (lineage.evolutions.has(id)) {
    return current
  }
  const record = yield* pipe(JournalEntry.cases.Evolution.make({ id, evolution }), JsonString.encode(JournalEntry))
  records.push(record)
  return `${current}${Array.join(records, "\n\n")}\n\n`
})

const lock = "Journal"

/** Whether evolutions are recorded. Off until enabled. The setting is in the provided database, which the worktrees of a repository share. */
export const enabled = Database.Database.use((db) =>
  db
    .select({ journal: T.settings.journal })
    .from(T.settings)
    .where(eq(T.settings.id, 1))
    .pipe(
      Effect.map(([saved]) => saved?.journal ?? false),
      Database.attempt
    )
)

const save = (journal: boolean) =>
  Database.Database.use((db) =>
    db
      .insert(T.settings)
      .values({ id: 1, journal })
      .onConflictDoUpdate({ target: T.settings.id, set: { journal } })
      .pipe(Effect.asVoid, Database.attempt)
  )

const file = Effect.gen(function* () {
  const { root } = yield* GitRoot
  return yield* Path.Path.useSync((path) => path.join(root, filename))
})

/** Starts recording, continuing the journal of a checkout that already has one. */
export const enable = save(true).pipe(Effect.withSpan("Journal.enable"))

/** Stops recording and deletes the journal of this checkout. */
export const disable = save(false).pipe(
  Effect.andThen(file),
  Effect.flatMap((file) => FileSystem.FileSystem.use((fs) => fs.remove(file))),
  Effect.catchReason("PlatformError", "NotFound", () => Effect.void),
  ProjectLock.withLock(lock),
  Effect.withSpan("Journal.disable")
)

/** Reads and verifies the journal of this checkout. A checkout without one has an empty lineage. */
export const read = file.pipe(
  Effect.flatMap((file) => FileSystem.FileSystem.use((fs) => fs.readFileString(file))),
  Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("")),
  Effect.flatMap(Lineage.fromString),
  Effect.withSpan("Journal.read")
)

/** Records nothing while the journal is disabled. */
export const append = Effect.fn("Journal.append")(function* (change: AppliedEvolution) {
  const recording = yield* enabled
  if (!recording) {
    return
  }
  const { root } = yield* GitRoot
  yield* pipe(
    (current: string | undefined) => appendEvolution(current ?? "", change),
    ProjectLock.updateFile(root, filename)
  )
}, ProjectLock.withLock(lock))
