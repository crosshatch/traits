import { Array } from "effect"

/**
 * Splits items into consecutive groups, each within the item count and the total weight.
 * An item heavier than the weight limit forms a group of its own.
 */
export const chunksByWeight = <A>(
  items: Iterable<A>,
  options: {
    readonly maxItems: number
    readonly maxWeight: number
    readonly weight: (item: A) => number
  }
): Array<Array.NonEmptyArray<A>> => {
  const groups: Array<Array.NonEmptyArray<A>> = []
  let group: Array<A> = []
  let total = 0
  for (const item of items) {
    const weight = options.weight(item)
    if (Array.isArrayNonEmpty(group) && (group.length >= options.maxItems || total + weight > options.maxWeight)) {
      groups.push(group)
      group = []
      total = 0
    }
    group.push(item)
    total += weight
  }
  if (Array.isArrayNonEmpty(group)) {
    groups.push(group)
  }
  return groups
}
