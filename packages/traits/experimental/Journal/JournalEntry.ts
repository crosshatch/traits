import { Schema as S } from "effect"

import { RecordedEvolution } from "../../Evolution/Evolution.ts"
import { Digest, ResolvedFile } from "../../schema/index.ts"

/** One journal record: a version of a trait file, or an evolution between versions. */
export type JournalEntry = typeof JournalEntry.Type
export const JournalEntry = S.TaggedUnion({
  Version: (ResolvedFile.ResolvedFile(S.String) satisfies S.Schema<ResolvedFile.ResolvedFile<string>>).fields,
  Evolution: { id: Digest.Digest, evolution: RecordedEvolution }
})
