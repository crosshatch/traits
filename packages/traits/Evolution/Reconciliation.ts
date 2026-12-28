import { Schema as S } from "effect"

import { EvolveInput } from "./evolve.ts"

/** A change found in tension with existing traits, with the changes drafted to settle that tension. */
export type Reconciliation = typeof Reconciliation.Type
export const Reconciliation = S.Struct({
  change: EvolveInput.annotateKey({ description: "The change exactly as proposeTraits reported it in tension." }),
  alternatives: S.Array(EvolveInput)
    .check(S.isBetweenLength(1, 3))
    .annotateKey({ description: "One to three complete changes that each settle the tension another way." })
}).annotate({ description: "A change in tension with existing traits and the alternatives that would settle it." })
