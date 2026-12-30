import * as Array from "effect/Array"
import * as Order from "effect/Order"

/** An embedding: a point in the space a model embeds text into, given by its coordinates. */
export type Vector = Float32Array<ArrayBuffer>

export const fromNumbers = (coordinates: ReadonlyArray<number>): Vector => Float32Array.from(coordinates)

/** The vector's coordinates as little-endian 32-bit floats. */
export const toBytes = (vector: Vector): Uint8Array<ArrayBuffer> =>
  new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength)

/** Copies the bytes, since a view into them may not start on a four-byte boundary. */
export const fromBytes = (bytes: Uint8Array): Vector => new Float32Array(new Uint8Array(bytes).buffer)

/** The sum of the products of two vectors' coordinates. Coordinates past the shorter of the two are ignored. */
export const dot = (self: Vector, that: Vector): number => {
  const length = Math.min(self.length, that.length)
  let sum = 0
  for (let i = 0; i < length; i++) {
    sum += self[i]! * that[i]!
  }
  return sum
}

/** The vector of length 1 pointing the same way, or the vector itself when it has no length. */
export const normalize = (self: Vector): Vector => {
  const length = Math.sqrt(dot(self, self))
  return length === 0 ? self : self.map((coordinate) => coordinate / length)
}

export interface Near<A> {
  readonly item: A
  /** The cosine of the angle between the item's vector and the query. Greater is nearer. */
  readonly similarity: number
}

const bySimilarity = Order.flip(Order.mapInput(Order.Number, (near: Near<unknown>) => near.similarity))

/** The items whose vectors are nearest the query, nearest first. Every vector must already be normalized. */
export const nearest = <A>(params: {
  readonly query: Vector
  readonly candidates: Iterable<A>
  readonly vector: (item: A) => Vector
  readonly limit: number
}): Array<Near<A>> =>
  Array.take(
    Array.sort(
      Array.map(Array.fromIterable(params.candidates), (item) => ({
        item,
        similarity: dot(params.query, params.vector(item))
      })),
      bySimilarity
    ),
    params.limit
  )
