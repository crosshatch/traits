import { Array, Effect, Option, String } from "effect"

import { encodeJsonString, type Trait } from "../Trait/Trait.ts"
import { TraitHistory } from "./TraitHistory.ts"
import { TraitSet } from "./TraitSet.ts"

const sameNames = Array.makeEquivalence(String.Equivalence)

/** Whether a trait says why it differs from what it was: in a new revision, or in a new lineage. */
export const saysWhy = (before: Trait, now: Trait): boolean => {
  const lineageAnew =
    now.lineage !== undefined &&
    (before.lineage === undefined ||
      before.lineage.because !== now.lineage.because ||
      !sameNames(before.lineage.from, now.lineage.from))
  const revisionAnew = now.revision !== undefined && now.revision !== before.revision
  return lineageAnew || revisionAnew
}

/** Whether a trait differs from what it was, in its frontmatter or in its body. */
const differs = Effect.fnUntraced(function* (before: Trait, now: Trait) {
  if (before.body !== now.body) {
    return true
  }
  const was = yield* encodeJsonString(before)
  const is = yield* encodeJsonString(now)
  return was !== is
})

/** Each trait in force that changed since the base says why. */
export const revisionsExplained = Effect.gen(function* () {
  const set = yield* TraitSet
  const history = yield* TraitHistory
  const byPath = new Map(Array.map(set.active, (located) => [located.path, located.trait] as const))
  const revised = yield* history.revised
  const problems: Array<string> = []
  for (const where of revised) {
    const now = byPath.get(where)
    const before = yield* history.activeAtBase(where)
    if (now === undefined || Option.isNone(before)) {
      continue
    }
    if ((yield* differs(before.value, now)) && !saysWhy(before.value, now)) {
      problems.push(`${where}: it was revised, so say why in its revision.`)
    }
  }
  return problems
})
