import { Effect } from "effect"

/**
 * Walks a graph breadth-first from some starting nodes, expanding each node
 * that is not terminal and visiting each node once, and gives the terminal
 * nodes it reaches, in the order it reaches them.
 */
export const resolveFrontier = <A, E, R>(options: {
  readonly start: Iterable<A>
  readonly isTerminal: (node: A) => boolean
  readonly expand: (node: A) => Effect.Effect<Iterable<A>, E, R>
  /** Nodes to treat as already visited, such as the one the start was expanded from. */
  readonly visited?: Iterable<A> | undefined
}): Effect.Effect<Array<A>, E, R> =>
  Effect.gen(function* () {
    const resolved: Array<A> = []
    const seen = new Set<A>(options.visited)
    const pending = [...options.start]
    for (let node = pending.shift(); node !== undefined; node = pending.shift()) {
      if (seen.has(node)) {
        continue
      }
      seen.add(node)
      if (options.isTerminal(node)) {
        resolved.push(node)
      } else {
        pending.push(...(yield* options.expand(node)))
      }
    }
    return resolved
  })
