import { Schema as S } from "effect"

import * as Trait from "../Trait/index.ts"
import * as Digest from "../util/Digest.ts"

// Share each evolution's pin arrays across its inputs and outputs, avoiding a cross product for many-to-many edits.
export type AdjacencyIndex = typeof AdjacencyIndex.Type
export const AdjacencyIndex = S.ReadonlyMap(Digest.Digest, Trait.TraitPin.pipe(S.Array, S.Array))
