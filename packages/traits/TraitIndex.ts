import type * as Lance from "@lancedb/lancedb"
import { Array, Effect, Predicate, Schema as S, Stream } from "effect"

import { EmbeddingIdentity } from "./Embedding/EmbeddingIdentity.ts"
import { embedDocument } from "./Embedding/EmbeddingPrompt.ts"
import type { Trait } from "./Trait/Trait.ts"
import { digest, TraitDigest } from "./Trait/TraitDigest.ts"
import { TraitName } from "./Trait/TraitName.ts"
import { vectorSearch } from "./VectorStore/search.ts"
import { tables } from "./VectorStore/VectorDatabase.ts"
import { tryVectorStore } from "./VectorStore/VectorStoreError.ts"
import * as VectorTable from "./VectorStore/VectorTable.ts"

/** What a trait is embedded by: what it is about and what it asserts, or its purpose when it says neither. */
const document = ({ subject, assertion, purpose }: Trait) => ({
  text: Array.match(Array.filter([subject, assertion], Predicate.isNotUndefined), {
    onEmpty: () => purpose,
    onNonEmpty: Array.join(" ")
  })
})

const Kept = S.Struct({
  name: TraitName,
  digest: TraitDigest.annotateKey({ description: "The digest of the trait as it was embedded." }),
  identity: S.String.annotateKey({ description: "The `EmbeddingIdentity` the trait was embedded under." })
}).annotate({
  description: "A trait an index keeps, without its embedding: what says whether the embedding is still the trait's."
})
const decodeKept = S.decodeUnknownEffect(S.Array(Kept))

/**
 * Brings the index of the name given up to date with the traits given, and opens it until the scope closes. A trait is
 * embedded only when it is new or its digest has changed, and one no longer given is removed. When the index was made
 * under another `EmbeddingIdentity`, such as by another model or in other dimensions, its vectors cannot be compared
 * with new ones, so every trait is embedded again.
 */
export const sync = Effect.fn("TraitIndex.sync")(function* (name: string, traits: Array.NonEmptyReadonlyArray<Trait>) {
  const identity = yield* EmbeddingIdentity
  const given = yield* Effect.forEach(
    traits,
    (trait) => digest(trait).pipe(Effect.map((digest) => ({ trait, digest }))),
    { concurrency: 1 }
  )
  const embed = (given: ReadonlyArray<{ readonly trait: Trait; readonly digest: TraitDigest }>) =>
    Effect.forEach(given, ({ trait }) => embedDocument(document(trait)), { concurrency: 1 }).pipe(
      Effect.map(Array.zipWith(given, (vector, { trait, digest }) => ({ name: trait.name, digest, identity, vector })))
    )
  const names = yield* Stream.runCollect(tables)
  if (!Array.contains(names, name)) {
    const rows = yield* embed(given)
    return yield* VectorTable.create(name, rows)
  }
  const table = yield* VectorTable.open(name)
  const kept = yield* tryVectorStore(
    "read the traits kept",
    () => table.query().select(["name", "digest", "identity"]).toArray(),
    name
  ).pipe(Effect.flatMap(decodeKept))
  if (Array.some(kept, (row) => row.identity !== identity)) {
    const rows = yield* embed(given)
    return yield* VectorTable.create(name, rows, { mode: "overwrite" })
  }
  const changed = Array.filter(
    given,
    ({ trait, digest }) => !Array.some(kept, (row) => row.name === trait.name && row.digest === digest)
  )
  const gone = Array.filter(kept, (row) => !Array.some(given, ({ trait }) => trait.name === row.name))
  if (Array.isReadonlyArrayNonEmpty(changed)) {
    const rows = yield* embed(changed)
    yield* VectorTable.upsert(table, "name", rows)
  }
  if (Array.isReadonlyArrayNonEmpty(gone)) {
    yield* VectorTable.remove(
      table,
      `name IN (${Array.join(
        Array.map(gone, (row) => `'${row.name}'`),
        ", "
      )})`
    )
  }
  return table
})

export type NearTrait = typeof NearTrait.Type
export const NearTrait = S.Struct({
  name: TraitName,
  digest: TraitDigest.annotateKey({ description: "The digest of the trait as the index keeps it." }),
  _distance: S.Finite.annotateKey({
    description: "The cosine distance between the two traits' embeddings. Less is nearer."
  })
}).annotate({
  description: "A trait an index keeps, with how near it is to another."
})

const search = vectorSearch(NearTrait)

export interface NearestOptions {
  /** The most traits to give. Defaults to 10. */
  readonly limit?: number | undefined
}

/**
 * The traits an index keeps that are nearest the one given, nearest first, leaving out the trait of the same name: the
 * ones a new or revised trait may repeat, refine or contradict, and so the only ones worth asking a model about.
 *
 * Nearness says two traits are about the same thing, and not whether they agree: a trait and its opposite are as near
 * as a trait and its paraphrase. So there is no distance to cut off at, and what the traits found have to do with the
 * one given is for a model to say.
 */
export const nearest = Effect.fn("TraitIndex.nearest")(function* (
  table: Lance.Table,
  trait: Trait,
  options: NearestOptions = {}
) {
  const vector = yield* embedDocument(document(trait))
  return yield* search(table, {
    vector,
    distanceType: "cosine",
    where: `name != '${trait.name}'`,
    select: ["name", "digest", "_distance"],
    limit: options.limit ?? 10
  })
})
