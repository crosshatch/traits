import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Number from "effect/Number"

import * as Vector from "../Vector.ts"

describe("vectors", () => {
  it("keeps a vector's coordinates through its bytes, whatever the bytes' alignment", () => {
    const bytes = Vector.toBytes(Vector.fromNumbers([0.25, -1, 3]))
    const shifted = new Uint8Array(bytes.length + 1)
    shifted.set(bytes, 1)
    assert.deepEqual([...Vector.fromBytes(bytes)], [0.25, -1, 3])
    assert.deepEqual([...Vector.fromBytes(shifted.subarray(1))], [0.25, -1, 3])
  })

  it("normalizes to length 1 and leaves a vector without length as it is", () => {
    assert.deepEqual(Array.map([...Vector.normalize(Vector.fromNumbers([3, 4]))], Number.round(1)), [0.6, 0.8])
    assert.deepEqual([...Vector.normalize(Vector.fromNumbers([0, 0]))], [0, 0])
  })

  it("gives the nearest items first, up to the limit", () => {
    const items = [
      { name: "far", vector: Vector.fromNumbers([0, 1]) },
      { name: "near", vector: Vector.fromNumbers([1, 0]) },
      { name: "between", vector: Vector.normalize(Vector.fromNumbers([1, 1])) }
    ]
    const near = Vector.nearest({
      query: Vector.fromNumbers([1, 0]),
      candidates: items,
      vector: (entry) => entry.vector,
      limit: 2
    })
    assert.deepEqual(
      Array.map(near, (neighbor) => neighbor.item.name),
      ["near", "between"]
    )
    assert.strictEqual(near[0]?.similarity, 1)
  })
})
