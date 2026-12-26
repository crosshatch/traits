import { Schema as S } from "effect"

import { Digest, ResolvedFile } from "../schema/index.ts"
import { RecordedEvolution } from "./Evolution.ts"

const Version = ResolvedFile.ResolvedFile(S.String) satisfies S.Schema<ResolvedFile.ResolvedFile<string>>

export type JournalEntry = typeof JournalEntry.Type
export const JournalEntry = S.TaggedUnion({
  Version: Version.fields,
  Evolution: { id: Digest.Digest, evolution: RecordedEvolution }
})
