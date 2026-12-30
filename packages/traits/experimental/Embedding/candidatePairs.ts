import * as Array from "effect/Array"
import * as Order from "effect/Order"
import * as Record from "effect/Record"

import type { WorkspacePath } from "../../schema/index.ts"
import type { TraitIndex } from "./TraitIndex.ts"
import * as Vector from "./Vector.ts"

/** How many of the nearest traits each trait is paired with unless told otherwise. */
export const defaultNeighbors = 8

const positionOf = (near: Vector.Near<{ readonly position: number }>) => near.item.position

const byRank = Order.mapInput(Order.Number, (ranked: { readonly rank: number }) => ranked.rank)

/**
 * Each indexed trait paired with the traits nearest it as a whole and by subject, limited to pairs holding a `focus`
 * path when given: the ones a search of every trait would also find for that path. A pair's `rank` is how far down either trait's nearest the other was found, 1 being the nearest.
 */
export const candidatePairs = ({
  index,
  focus,
  neighbors = defaultNeighbors
}: {
  readonly index: TraitIndex
  readonly focus?: ReadonlySet<WorkspacePath> | undefined
  readonly neighbors?: number | undefined
}) => {
  const entries = Array.map(index.entries, (entry, position) => ({ ...entry, position }))
  const withSubject = Array.flatMap(entries, ({ subject, ...entry }) =>
    subject === undefined ? [] : [{ ...entry, subject }]
  )
  const pairs = Array.flatMap(entries, ({ position, whole, subject }) => {
    const others = Array.filter(entries, (other) => other.position !== position)
    const otherSubjects = Array.filter(withSubject, (other) => other.position !== position)
    const byWhole = Vector.nearest({
      query: whole,
      candidates: others,
      vector: (other) => other.whole,
      limit: neighbors
    })
    const bySubject =
      subject === undefined
        ? []
        : Vector.nearest({
            query: subject,
            candidates: otherSubjects,
            vector: (other) => other.subject,
            limit: neighbors
          })
    return Array.flatMap([Array.map(byWhole, positionOf), Array.map(bySubject, positionOf)], (near) =>
      Array.map(near, (other, place) => {
        const [first, second] = position < other ? [position, other] : [other, position]
        return {
          key: `${first},${second}`,
          first: entries[first]!.trait,
          second: entries[second]!.trait,
          rank: place + 1
        }
      })
    )
  })
  const inFocus = Array.filter(
    pairs,
    (pair) => focus === undefined || focus.has(pair.first.pin.path) || focus.has(pair.second.pin.path)
  )
  return Array.map(Record.values(Array.groupBy(inFocus, (candidate) => candidate.key)), (found) => {
    const { first, second, rank } = Array.min(found, byRank)
    return { first, second, rank }
  })
}
