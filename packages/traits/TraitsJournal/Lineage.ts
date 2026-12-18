import { Array, Effect, Order, pipe, Schema as S, String } from "effect"

import * as Trait from "../Trait/index.ts"
import * as Digest from "../util/Digest.ts"
import * as JsonString from "../util/JsonString.ts"
import { AdjacencyIndex } from "./AdjacencyIndex.ts"
import { Evolution } from "./Evolution.ts"
import { JournalIntegrityError, JournalIntegrityErrorReason } from "./JournalIntegrityError.ts"
import { TraitsJournalEntry } from "./TraitsJournalEntry.ts"

export type Lineage = typeof Lineage.Type
export const Lineage = S.Struct({
  versions: S.ReadonlyMap(Digest.Digest, Trait.Trait),
  evolutions: S.ReadonlyMap(Digest.Digest, Evolution),
  parents: AdjacencyIndex,
  children: AdjacencyIndex
})

/** Verify both kinds of records before resolving pins. Branches can contribute the same records in different orders. */
export const fromString = Effect.fn("Lineage.fromString")(function* (text: string) {
  const versions = new Map<Digest.Digest, Trait.Trait>()
  const evolutions = new Map<Digest.Digest, Evolution>()
  const parents = new Map<Digest.Digest, Array<ReadonlyArray<Trait.TraitPin>>>()
  const children = new Map<Digest.Digest, Array<ReadonlyArray<Trait.TraitPin>>>()
  if (text === "") return { versions, evolutions, parents, children }
  if (!String.endsWith(text, "\n"))
    return yield* JournalIntegrityError.make({ reason: JournalIntegrityErrorReason.cases.IncompleteEntry.make({}) })
  for (const record of pipe(text, String.slice(0, -1), String.split("\n"))) {
    const entry = yield* pipe(record, JsonString.decode(TraitsJournalEntry))
    if (entry._tag === "Version") {
      const { trait, digest: expected } = entry.resolved
      const digest = yield* pipe(trait, Digest.digest(Trait.Trait))
      if (digest !== expected)
        return yield* JournalIntegrityError.make({
          reason: JournalIntegrityErrorReason.cases.TraitDigestMismatch.make({
            name: trait.name,
            expected,
            actual: digest
          })
        })
      versions.set(digest, trait)
    } else {
      const id = yield* pipe(entry.evolution, Digest.digest(Evolution))
      if (id !== entry.id)
        return yield* JournalIntegrityError.make({
          reason: JournalIntegrityErrorReason.cases.EvolutionDigestMismatch.make({ expected: entry.id, actual: id })
        })
      evolutions.set(id, entry.evolution)
    }
  }
  for (const { before, after } of evolutions.values()) {
    for (const { digest, name } of [...before, ...after]) {
      if (versions.get(digest)?.name !== name) {
        return yield* JournalIntegrityError.make({
          reason: JournalIntegrityErrorReason.cases.MissingVersion.make({ pin: { name, digest } })
        })
      }
    }
    for (const { digest } of after) parents.getOrInsertComputed(digest, () => []).push(before)
    for (const { digest } of before) children.getOrInsertComputed(digest, () => []).push(after)
  }
  return { versions, evolutions, parents, children }
})

const pinOrder = Order.combine(
  Order.mapInput(String.Order, (pin: Trait.TraitPin) => pin.name),
  Order.mapInput(String.Order, (pin: Trait.TraitPin) => pin.digest)
)

const adjacent = (lineage: Lineage, pin: Trait.TraitPin, index: AdjacencyIndex): ReadonlyArray<Trait.TraitPin> => {
  if (lineage.versions.get(pin.digest)?.name !== pin.name) return []
  const pins = new Map<Digest.Digest, Trait.TraitPin>()
  for (const group of index.get(pin.digest) ?? []) {
    for (const other of group) {
      if (other.digest !== pin.digest) pins.set(other.digest, other)
    }
  }
  return Array.sort(pins.values(), pinOrder)
}

/** Distinct immediate parents of this version, ordered by name and then digest. */
export const parents = (lineage: Lineage, pin: Trait.TraitPin) => adjacent(lineage, pin, lineage.parents)

/** Distinct immediate children of this version, ordered by name and then digest. */
export const children = (lineage: Lineage, pin: Trait.TraitPin) => adjacent(lineage, pin, lineage.children)
