import { Schema as S } from "effect"

import { FilePin } from "../Input/FilePin.ts"

// Share each evolution's pin arrays across its inputs and outputs, avoiding a cross product for many-to-many edits.
export type AdjacencyIndex = typeof AdjacencyIndex.Type
export const AdjacencyIndex = S.HashMap(FilePin, FilePin.pipe(S.Array, S.Array))
