import {
  Array,
  Context,
  DateTime,
  Effect,
  FileSystem,
  HashMap,
  Layer,
  Path,
  pipe,
  type PlatformError,
  type Schema as S
} from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import type * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import * as ContextUtil from "../util/ContextUtil.ts"
import * as Digest from "../util/Digest.ts"
import * as JsonString from "../util/JsonString.ts"
import { Evolution } from "./Evolution.ts"
import type { JournalIntegrityError } from "./JournalIntegrityError.ts"
import * as Lineage from "./Lineage.ts"
import type { ResolvedEvolution } from "./ResolvedEvolution.ts"
import { TraitsJournalEntry } from "./TraitsJournalEntry.ts"

export const filename = "traits.journal"

const appendEvolution = Effect.fn("TraitsJournal.appendEvolution")(function* (
  current: string,
  resolvedEvolution: ResolvedEvolution
) {
  const lineage = yield* Lineage.fromString(current)
  const records: Array<string> = []
  let versions = lineage.versions
  const recordVersion = Effect.fnUntraced(function* (input: Input.Input) {
    const file = yield* Input.pin(input)
    if (HashMap.has(versions, file)) return file
    versions = HashMap.set(versions, file, input.content)
    const record = yield* pipe(
      TraitsJournalEntry.cases.Version.make({ file, content: input.content }),
      JsonString.encodeCompact(TraitsJournalEntry)
    )
    records.push(record)
    return file
  })
  const before = yield* Effect.forEach(resolvedEvolution.before, recordVersion, { concurrency: 1 })
  const after = yield* Effect.forEach(resolvedEvolution.after, recordVersion, { concurrency: 1 })
  const timestamp = yield* DateTime.now
  const evolution = { ...resolvedEvolution, before, after, timestamp }
  const id = yield* pipe(evolution, Digest.fromJson(Evolution))
  if (lineage.evolutions.has(id)) return current
  const record = yield* pipe(
    TraitsJournalEntry.cases.Evolution.make({ id, evolution }),
    JsonString.encodeCompact(TraitsJournalEntry)
  )
  records.push(record)
  return `${current}${Array.join(records, "\n")}\n`
})

export type TraitReadError = PlatformError.PlatformError | S.SchemaError | JournalIntegrityError

export class TraitsJournal extends Context.Service<
  TraitsJournal,
  {
    readonly read: Effect.Effect<Lineage.Lineage, TraitReadError>
    readonly append: (
      resolvedEvolution: ResolvedEvolution
    ) => Effect.Effect<void, TraitReadError | Database.DatabaseError>
  }
>()("traits/TraitsJournal/TraitsJournal") {}

export const layerFromFs = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const context = yield* ContextUtil.pick(
    FileSystem.FileSystem,
    Path.Path,
    ProjectLock.ProjectLock,
    CryptoDigest.Digest
  )
  const read = fs.readFileString(path.join(root, filename)).pipe(
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("")),
    Effect.flatMap(Lineage.fromString),
    Effect.provide(context),
    Effect.withSpan("TraitsJournal.read")
  )
  const append = Effect.fn("TraitsJournal.append")(function* (resolvedEvolution: ResolvedEvolution) {
    yield* pipe(
      (current: string | undefined) => appendEvolution(current ?? "", resolvedEvolution),
      ProjectLock.updateFile(root, filename)
    )
  }, Effect.provide(context))
  return { read, append }
}).pipe(Layer.effect(TraitsJournal))
