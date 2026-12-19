import { Schema as S } from "effect"

import * as Trait from "../Trait/index.ts"
import * as Digest from "../util/Digest.ts"
import { Evolution } from "./Evolution.ts"

export type TraitsJournalEntry = typeof TraitsJournalEntry.Type
export const TraitsJournalEntry = S.TaggedUnion({
  Version: { resolved: Trait.ResolvedTrait },
  Evolution: { id: Digest.Digest, evolution: Evolution }
})
