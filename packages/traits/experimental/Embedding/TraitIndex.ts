import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"

import type { ResolvedFile } from "../../schema/index.ts"
import type { Trait } from "../../Trait/index.ts"
import * as Embeddings from "./Embeddings.ts"
import * as Vector from "./Vector.ts"

const relatedLimit = 10

/** What a trait is embedded by as a whole: its name as words, what it is about, what it asserts and why. */
export const embeddingText = (trait: Trait) =>
  Array.join(
    Array.filter(
      [String.replaceAll(trait.name, "-", " "), trait.subject, trait.assertion, trait.purpose],
      Predicate.isNotUndefined
    ),
    "\n"
  )

/** One trait as a search finds it: by all it says and, when it has one, by its subject alone. */
export interface TraitIndexEntry {
  readonly trait: ResolvedFile.ResolvedFile<Trait>
  readonly whole: Vector.Vector
  readonly subject: Vector.Vector | undefined
}

/**
 * The traits a search can find, each with its embeddings. It holds the traits as they were when it was made and no
 * others, so one made from the current traits never finds a trait since changed or removed.
 */
export interface TraitIndex {
  readonly entries: ReadonlyArray<TraitIndexEntry>
}

/** Embeds the traits not embedded before and gives the index of them all. */
export const make = Effect.fn("TraitIndex.make")(function* (traits: ReadonlyArray<ResolvedFile.ResolvedFile<Trait>>) {
  const subjects = Array.flatMap(traits, ({ content }, position) =>
    content.subject === undefined ? [] : [{ position, text: content.subject }]
  )
  const vectors = yield* Embeddings.embed([
    ...Array.map(traits, (trait) => embeddingText(trait.content)),
    ...Array.map(subjects, (subject) => subject.text)
  ])
  const subjectOf = new Map(
    Array.map(subjects, (subject, offset) => [subject.position, vectors[traits.length + offset]!] as const)
  )
  return {
    entries: Array.map(traits, (trait, position) => ({
      trait,
      whole: vectors[position]!,
      subject: subjectOf.get(position)
    }))
  } satisfies TraitIndex
})

/** The indexed traits nearest some text, nearest first: the ones it may repeat, refine or contradict. */
export const nearest = Effect.fn("TraitIndex.nearest")(function* (index: TraitIndex, text: string) {
  if (Array.isReadonlyArrayEmpty(index.entries)) {
    return []
  }
  const [query] = yield* Embeddings.embed([text])
  if (query === undefined) {
    return []
  }
  return Array.map(
    Vector.nearest({ query, candidates: index.entries, vector: (entry) => entry.whole, limit: relatedLimit }),
    (neighbor) => neighbor.item.trait
  )
})
