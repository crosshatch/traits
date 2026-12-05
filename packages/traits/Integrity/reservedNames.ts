import { Array, Effect } from "effect"

import { TraitSet } from "./TraitSet.ts"

/** No name is both in force and retired. */
export const reservedNames = Effect.gen(function* () {
  const set = yield* TraitSet
  const activeNames = new Set(Array.map(set.active, (v) => v.trait.name))
  return Array.flatMap(set.retired, ({ path, trait }) =>
    activeNames.has(trait.name)
      ? [`${path}: ${trait.name} is retired, so its name stays reserved and no trait in force may take it.`]
      : []
  )
})
