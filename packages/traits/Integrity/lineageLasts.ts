import { Array, Effect, Option, pipe, String } from "effect"

import type { TraitName } from "../Trait/TraitName.ts"
import { resolveFrontier } from "../util/resolveFrontier.ts"
import { TraitHistory } from "./TraitHistory.ts"
import { TraitSet } from "./TraitSet.ts"

/** Each trait descends only from traits that will still exist once the change merges. */
export const lineageLasts = Effect.gen(function* () {
  const set = yield* TraitSet
  const history = yield* TraitHistory
  const all = [...set.active, ...set.retired]
  const current = new Set(Array.map(all, ({ trait }) => trait.name))
  const unknown = Array.flatMap(all, ({ path: where, trait }) =>
    pipe(
      trait.lineage?.from ?? Array.empty<TraitName>(),
      Array.filter((from) => !current.has(from)),
      Array.map((from) => ({ where, from }))
    )
  )
  const problems: Array<string> = []
  if (!Array.isReadonlyArrayNonEmpty(unknown)) {
    return problems
  }
  const kept = yield* history.names
  const lasting = (name: TraitName) => current.has(name) || kept.has(name)

  /** What a trait that will not last descended from, followed back to traits that will; none when it never existed. */
  const lastingSources = Effect.fnUntraced(function* (name: TraitName) {
    const first = yield* history.lineageOf(name)
    if (Option.isNone(first)) {
      return first
    }
    const resolved = yield* resolveFrontier({
      start: first.value,
      visited: [name],
      isTerminal: lasting,
      expand: (source) =>
        Effect.map(
          history.lineageOf(source),
          Option.getOrElse(() => [])
        )
    })
    return Option.some<ReadonlyArray<TraitName>>(Array.sort(resolved, String.Order))
  })

  for (const { where, from } of unknown) {
    if (lasting(from)) {
      continue
    }
    const descends = `${where}: it descends from ${from}`
    const sources = yield* lastingSources(from)
    if (Option.isNone(sources)) {
      problems.push(`${descends}, which is not a trait and never was one.`)
    } else if (Array.isReadonlyArrayNonEmpty(sources.value)) {
      problems.push(
        `${descends}, which was added and removed in this change and will not exist once it merges; descend from ${Array.join(sources.value, ", ")} instead.`
      )
    } else {
      problems.push(
        `${descends}, which was added and removed in this change and will not exist once it merges; it descended from no trait that will, so leave it out.`
      )
    }
  }
  return problems
})
