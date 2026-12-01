import { Schema as S } from "effect"

import { TraitPin } from "../TraitPin.ts"
import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type JournalNote = typeof JournalNote.Type
export const JournalNote = S.String.check(isNonBlankPattern, S.isMaxLength(2_000)).annotate({
  description:
    "What a change to a source's traits did and why, such as the feedback that prompted a trait or why another was divided."
})

export type JournalRecord = typeof JournalRecord.Type
export const JournalRecord = S.Struct({
  note: JournalNote,
  from: S.Array(TraitPin).annotateKey({
    description:
      "The traits the change drew on, as they stood before it: the ones it changed, and the ones it removed. None when it only added traits."
  }),
  to: S.Array(TraitPin).annotateKey({
    description:
      "The traits the change left, as it left them: the ones it added, and the ones it changed. None when it only removed traits."
  }),
  at: S.DateTimeUtcFromString.annotateKey({
    description:
      "When the change was made, by which records are put in order. For a change made on a branch that is when it was written, not when the branch was merged."
  })
}).annotate({
  description:
    "One operation of a change an agent made to a source's traits, as the source's journal keeps it. It says what the operation did at the time and is never rewritten, so it stays in the journal after its traits are changed again or removed. A change made by hand has no record."
})
