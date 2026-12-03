import { Schema as S } from "effect"

import { TraitPreludeItem } from "./TraitPreludeItem.ts"

export type TraitPrelude = typeof TraitPrelude.Type
export const TraitPrelude = S.Union([TraitPreludeItem, S.NonEmptyArray(TraitPreludeItem)]).annotate({
  description:
    "Steps to be carried out by subagents before trait evaluation. One step can be written on its own in place of a list of one."
})
