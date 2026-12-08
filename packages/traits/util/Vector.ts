import { Array, Number, Option, Schema as S } from "effect"

export type Vector = typeof Vector.Type
export const Vector = S.Array(S.Finite).annotate({
  description: "An embedding: a point in the space a model embeds text into, given by its coordinates."
})

export const decodeList = S.decodeUnknownEffect(S.Array(Vector))

/** The sum of the products of two vectors' coordinates. Coordinates past the shorter of the two are ignored. */
export const dot = (self: Vector, that: Vector): number => {
  const length = Math.min(self.length, that.length)
  let sum = 0
  for (let i = 0; i < length; i++) {
    sum += self[i]! * that[i]!
  }
  return sum
}

/** The length of a vector. */
export const magnitude = (self: Vector): number => Math.sqrt(dot(self, self))

/** The vector of length 1 pointing the same way, or the vector itself when it has no length. */
export const normalize = (self: Vector): Vector => {
  const length = magnitude(self)
  return length === 0 ? self : Array.map(self, (coordinate) => coordinate / length)
}

/** The cosine of the angle between two vectors: 1 when they point the same way, 0 when either has no length. */
export const cosineSimilarity = (self: Vector, that: Vector): number =>
  Number.divide(dot(self, that), magnitude(self) * magnitude(that)).pipe(Option.getOrElse(() => 0))

/** One less the cosine similarity of two vectors, as LanceDB measures `cosine` distance. */
export const cosineDistance = (self: Vector, that: Vector): number => 1 - cosineSimilarity(self, that)
