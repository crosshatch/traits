import {
  Array,
  Context,
  DateTime,
  Effect,
  FileSystem,
  Layer,
  Path,
  pipe,
  type PlatformError,
  type Schema as S
} from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Trait from "../Trait/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as Digest from "../util/Digest.ts"
import * as JsonString from "../util/JsonString.ts"
import { Mutex, type MutexError } from "../util/Mutex.ts"
import { Evolution } from "./Evolution.ts"
import { JournalIntegrityError, JournalIntegrityErrorReason } from "./JournalIntegrityError.ts"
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
  for (const resolved of [...resolvedEvolution.before, ...resolvedEvolution.after]) {
    const digest = yield* pipe(resolved.trait, Digest.digest(Trait.Trait))
    if (digest !== resolved.digest)
      return yield* JournalIntegrityError.make({
        reason: JournalIntegrityErrorReason.cases.TraitDigestMismatch.make({
          name: resolved.trait.name,
          expected: resolved.digest,
          actual: digest
        })
      })
    if (lineage.versions.has(digest)) continue
    lineage.versions.set(digest, resolved.trait)
    const record = yield* pipe(
      TraitsJournalEntry.cases.Version.make({ resolved }),
      JsonString.encodeCompact(TraitsJournalEntry)
    )
    records.push(record)
  }
  const timestamp = yield* DateTime.now
  const evolution = {
    ...resolvedEvolution,
    before: Array.map(resolvedEvolution.before, ({ trait, digest }) => ({ name: trait.name, digest })),
    after: Array.map(resolvedEvolution.after, ({ trait, digest }) => ({ name: trait.name, digest })),
    timestamp
  }
  const id = yield* pipe(evolution, Digest.digest(Evolution))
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
    readonly append: (resolvedEvolution: ResolvedEvolution) => Effect.Effect<void, TraitReadError | MutexError>
  }
>()("traits/TraitsJournal/TraitsJournal") {}

export const layerFromFs = Layer.effect(
  TraitsJournal,
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const context = yield* Effect.context<FileSystem.FileSystem | Path.Path | Mutex | CryptoDigest.Digest>().pipe(
      Effect.map(Context.pick(FileSystem.FileSystem, Path.Path, Mutex, CryptoDigest.Digest))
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
        AtomicFile.update(root, filename)
      )
    }, Effect.provide(context))
    return { read, append }
  })
)
