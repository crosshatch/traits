import { Schema as S } from "effect"

import { TraitPin } from "../Trait/TraitPin.ts"
import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type JournalNote = typeof JournalNote.Type
export const JournalNote = S.String.check(isNonBlankPattern, S.isMaxLength(2_000))

export type JournalRecord = typeof JournalRecord.Type
export const JournalRecord = S.Struct({
  note: JournalNote,
  from: S.Array(TraitPin),
  to: S.Array(TraitPin),
  at: S.DateTimeUtcFromString
})
