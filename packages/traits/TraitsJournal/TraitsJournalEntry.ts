import { Schema as S } from "effect"

import { FilePin } from "../Input/FilePin.ts"
import * as Digest from "../util/Digest.ts"
import { Evolution } from "./Evolution.ts"

export type TraitsJournalEntry = typeof TraitsJournalEntry.Type
export const TraitsJournalEntry = S.TaggedUnion({
  Version: { file: FilePin, content: S.String },
  Evolution: { id: Digest.Digest, evolution: Evolution }
})
