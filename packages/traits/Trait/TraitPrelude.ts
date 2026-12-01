import { Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

export type TraitPreludeStep = typeof TraitPreludeStep.Type
export const TraitPreludeStep = S.String.check(isNonBlankPattern, S.isMaxLength(300))
  .pipe(S.brand("traits/TraitPreludeStep"))
  .annotate({
    description:
      "One setup instruction for an agent to carry out, in at most 300 characters: what to find or do, not how, and only what the check needs."
  })

export type TraitPrelude = typeof TraitPrelude.Type
export const TraitPrelude = S.NonEmptyArray(TraitPreludeStep).pipe(S.toCodecArrayFromSingle).annotate({
  description:
    "Steps to be carried out by subagents before trait evaluation. One step can be written on its own in place of a list of one."
})
