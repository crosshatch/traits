import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import type { PlacedChange } from "../Evolution/index.ts"
import * as Trait from "../Trait/index.ts"
import { detect } from "./detect.ts"
import type { Tension } from "./Tension.ts"

/**
 * The tensions that proposed changes would leave: between each trait they would write and every trait they keep, and
 * among the traits they would write. The traits they replace are left out.
 */
export const detectChanges = Effect.fn("Tension.detectChanges")(function* (
  changes: ReadonlyArray<PlacedChange.PlacedChange>
) {
  const proposed = Array.flatMap(changes, (change) => change.proposed)
  if (Array.isReadonlyArrayEmpty(proposed)) {
    return Array.empty<Tension>()
  }
  const focus = new Set(Array.map(proposed, (trait) => trait.pin.path))
  const replaced = new Set(Array.flatMap(changes, (placed) => placed.change.before ?? []))
  const traits = yield* Trait.traits
  return yield* detect({
    traits: [...proposed, ...Array.filter(traits, ({ pin }) => !focus.has(pin.path) && !replaced.has(pin.path))],
    focus
  }).pipe(Effect.map((detected) => detected.tensions))
})
