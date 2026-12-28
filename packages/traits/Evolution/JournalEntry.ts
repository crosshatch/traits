import { Schema as S } from "effect"

import { Digest, ResolvedFile } from "../schema/index.ts"
import { RecordedEvolution } from "./Evolution.ts"

export type JournalEntry = typeof JournalEntry.Type
export const JournalEntry = S.TaggedUnion({
  Version: (ResolvedFile.ResolvedFile(S.String) satisfies S.Schema<ResolvedFile.ResolvedFile<string>>).fields,
  Evolution: { id: Digest.Digest, evolution: RecordedEvolution }
})
