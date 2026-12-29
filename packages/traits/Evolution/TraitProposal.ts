import { Schema as S } from "effect"

import { EvolveInput } from "./evolve.ts"
import { Reconciliation } from "./Reconciliation.ts"

/** One change put to the user, alone or with the alternatives that would settle its tensions. */
export type TraitProposal = typeof TraitProposal.Type
export const TraitProposal = S.Union([Reconciliation, EvolveInput])
