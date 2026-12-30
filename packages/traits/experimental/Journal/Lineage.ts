import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Equal from "effect/Equal"
import { pipe } from "effect/Function"
import * as HashMap from "effect/HashMap"
import * as HashSet from "effect/HashSet"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { RecordedEvolution } from "../../Evolution/Evolution.ts"
import { Digest, FilePin } from "../../schema/index.ts"
import * as JsonString from "../../util/JsonString.ts"
import { JournalEntry } from "./JournalEntry.ts"
import { JournalIntegrityError, JournalIntegrityErrorReason } from "./JournalIntegrityError.ts"

/** Share each evolution's pin arrays across its inputs and outputs, avoiding a cross product for many-to-many edits. */
export type AdjacencyIndex = typeof AdjacencyIndex.Type
export const AdjacencyIndex = S.HashMap(FilePin.FilePin, FilePin.FilePin.pipe(S.Array, S.Array))

/** The trait versions and evolutions a journal records, indexed by the versions each version came from and led to. */
export type Lineage = typeof Lineage.Type
export const Lineage = S.Struct({
  versions: S.HashMap(FilePin.FilePin, S.String),
  evolutions: S.ReadonlyMap(Digest.Digest, RecordedEvolution),
  parents: AdjacencyIndex,
  children: AdjacencyIndex
})

/** Verify both kinds of records before resolving pins. Branches can contribute the same records in different orders. */
export const fromString = Effect.fn("Lineage.fromString")(function* (text: string) {
  let versions = HashMap.empty<FilePin.FilePin, string>()
  const evolutions = new Map<Digest.Digest, RecordedEvolution>()
  let parents: AdjacencyIndex = HashMap.empty()
  let children: AdjacencyIndex = HashMap.empty()
  if (text === "") {
    return { versions, evolutions, parents, children }
  }
  if (!String.endsWith(text, "\n\n")) {
    return yield* JournalIntegrityError.make({ reason: JournalIntegrityErrorReason.cases.IncompleteEntry.make({}) })
  }
  for (const record of pipe(text, String.slice(0, -2), String.split("\n\n"))) {
    const entry = yield* pipe(record, JsonString.decode(JournalEntry))
    if (entry._tag === "Version") {
      const { pin, content } = entry
      const actual = yield* FilePin.fromInput({ path: pin.path, content })
      if (actual.digest !== pin.digest) {
        return yield* JournalIntegrityError.make({
          reason: JournalIntegrityErrorReason.cases.TraitDigestMismatch.make({
            path: pin.path,
            digests: { expected: pin.digest, actual: actual.digest }
          })
        })
      }
      versions = HashMap.set(versions, pin, content)
    } else {
      const id = yield* pipe(entry.evolution, Digest.fromJson(RecordedEvolution))
      if (id !== entry.id) {
        return yield* JournalIntegrityError.make({
          reason: JournalIntegrityErrorReason.cases.EvolutionDigestMismatch.make({
            digests: { expected: entry.id, actual: id }
          })
        })
      }
      evolutions.set(id, entry.evolution)
    }
  }
  for (const { before, after } of evolutions.values()) {
    for (const file of [...before, ...after]) {
      if (!HashMap.has(versions, file)) {
        return yield* JournalIntegrityError.make({
          reason: JournalIntegrityErrorReason.cases.MissingVersion.make({ pin: file })
        })
      }
    }
    for (const file of after) {
      parents = link({ index: parents, file, group: before })
    }
    for (const file of before) {
      children = link({ index: children, file, group: after })
    }
  }
  return { versions, evolutions, parents, children }
})

const link = (params: {
  readonly index: AdjacencyIndex
  readonly file: FilePin.FilePin
  readonly group: ReadonlyArray<FilePin.FilePin>
}) =>
  HashMap.modifyAt(params.index, params.file, (groups) =>
    Option.some([...(Option.getOrUndefined(groups) ?? []), params.group])
  )

const pinOrder = Order.combine(
  Order.mapInput(String.Order, (pin: FilePin.FilePin) => pin.path),
  Order.mapInput(String.Order, (pin: FilePin.FilePin) => pin.digest)
)

const adjacent = (index: AdjacencyIndex, file: FilePin.FilePin) => {
  const groups = index.pipe(HashMap.get(file), Option.getOrUndefined) ?? []
  let pins = HashSet.empty<FilePin.FilePin>()
  for (const group of groups) {
    for (const other of group) {
      if (!Equal.equals(other, file)) {
        pins = HashSet.add(pins, other)
      }
    }
  }
  return Array.sort(pins, pinOrder)
}

export const parents = (lineage: Lineage, file: FilePin.FilePin) => adjacent(lineage.parents, file)

export const children = (lineage: Lineage, file: FilePin.FilePin) => adjacent(lineage.children, file)
