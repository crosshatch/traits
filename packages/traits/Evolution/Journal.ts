import { eq } from "drizzle-orm"
import { Array, Context, DateTime, Effect, FileSystem, HashMap, Layer, Path, pipe } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { Digest, type FileAccessError } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as ContextUtil from "../util/ContextUtil.ts"
import * as JsonString from "../util/JsonString.ts"
import { type AppliedEvolution, RecordedEvolution } from "./Evolution.ts"
import { JournalEntry } from "./JournalEntry.ts"
import type { JournalIntegrityError } from "./JournalIntegrityError.ts"
import * as Lineage from "./Lineage.ts"

export const filename = "traits.journal"

const appendEvolution = Effect.fn("Journal.appendEvolution")(function* (current: string, change: AppliedEvolution) {
  const lineage = yield* Lineage.fromString(current)
  const records: Array<string> = []
  let versions = lineage.versions
  const recordVersion = Effect.fnUntraced(function* (input: Input.Input) {
    const file = yield* Input.pin(input)
    if (HashMap.has(versions, file)) return file
    versions = HashMap.set(versions, file, input.content)
    const record = yield* pipe(
      JournalEntry.cases.Version.make({ file, content: input.content }),
      JsonString.encodeCompact(JournalEntry)
    )
    records.push(record)
    return file
  })
  const before = yield* Effect.forEach(change.before, recordVersion, { concurrency: 1 })
  const after = yield* Effect.forEach(change.after, recordVersion, { concurrency: 1 })
  const timestamp = yield* DateTime.now
  const evolution = { ...change, before, after, timestamp }
  const id = yield* pipe(evolution, Digest.fromJson(RecordedEvolution))
  if (lineage.evolutions.has(id)) return current
  const record = yield* pipe(
    JournalEntry.cases.Evolution.make({ id, evolution }),
    JsonString.encodeCompact(JournalEntry)
  )
  records.push(record)
  return `${current}${Array.join(records, "\n")}\n`
})

export class Journal extends Context.Service<
  Journal,
  {
    /** Whether evolutions are recorded. Off until enabled, and shared by the worktrees of the repository. */
    readonly enabled: Effect.Effect<boolean, Database.DatabaseError>
    /** Starts recording, continuing the journal of a checkout that already has one. */
    readonly enable: Effect.Effect<void, Database.DatabaseError>
    /** Stops recording and deletes the journal of this checkout. */
    readonly disable: Effect.Effect<void, FileAccessError | Database.DatabaseError>
    /** Reads and verifies the journal of this checkout. A checkout without one has an empty lineage. */
    readonly read: Effect.Effect<Lineage.Lineage, FileAccessError | JournalIntegrityError>
    /** Records nothing while the journal is disabled. */
    readonly append: (
      change: AppliedEvolution
    ) => Effect.Effect<void, FileAccessError | JournalIntegrityError | Database.DatabaseError>
  }
>()("traits/Evolution/Journal") {}

const lock = "Journal"

export const layerFromFs = Effect.gen(function* () {
  const { root, main } = yield* GitRoot
  const directory = main ?? root
  const db = directory === root ? yield* Database.Database : yield* Database.openAt(directory)
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const context = yield* ContextUtil.pick(
    FileSystem.FileSystem,
    Path.Path,
    ProjectLock.ProjectLock,
    CryptoDigest.Digest
  )
  const file = path.join(root, filename)
  const enabled = db
    .select({ journal: T.settings.journal })
    .from(T.settings)
    .where(eq(T.settings.id, 1))
    .pipe(
      Effect.map(([saved]) => saved?.journal ?? false),
      Database.attempt
    )
  const save = (journal: boolean) =>
    db
      .insert(T.settings)
      .values({ id: 1, journal })
      .onConflictDoUpdate({ target: T.settings.id, set: { journal } })
      .pipe(Effect.asVoid, Database.attempt)
  const enable = save(true).pipe(Effect.withSpan("Journal.enable"))
  const disable = save(false).pipe(
    Effect.andThen(fs.remove(file)),
    Effect.catchReason("PlatformError", "NotFound", () => Effect.void),
    ProjectLock.withLock(lock),
    Effect.provide(context),
    Effect.withSpan("Journal.disable")
  )
  const read = fs.readFileString(file).pipe(
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("")),
    Effect.flatMap(Lineage.fromString),
    Effect.provide(context),
    Effect.withSpan("Journal.read")
  )
  const append = Effect.fn("Journal.append")(
    function* (change: AppliedEvolution) {
      const recording = yield* enabled
      if (!recording) return
      yield* pipe(
        (current: string | undefined) => appendEvolution(current ?? "", change),
        ProjectLock.updateFile(root, filename)
      )
    },
    ProjectLock.withLock(lock),
    Effect.provide(context)
  )
  return { enabled, enable, disable, read, append }
}).pipe(Layer.effect(Journal))
