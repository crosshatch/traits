import { Schema as S } from "effect"

import { ResolvedFile } from "../Input/ResolvedFile.ts"
import * as Digest from "../schema/Digest.ts"
import { RecordedEvolution } from "./Evolution.ts"

const Version = ResolvedFile(S.String) satisfies S.Schema<ResolvedFile<string>>

export type TraitsJournalEntry = typeof TraitsJournalEntry.Type
export const TraitsJournalEntry = S.TaggedUnion({
  Version: Version.fields,
  Evolution: { id: Digest.Digest, evolution: RecordedEvolution }
})
