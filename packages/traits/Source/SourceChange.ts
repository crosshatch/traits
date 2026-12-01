import { Schema as S, Array, flow } from "effect"

import { Trait } from "../Trait/Trait.ts"
import { TraitName } from "../Trait/TraitName.ts"
import { JournalNote } from "./JournalRecord.ts"

const removes = S.NonEmptyArray(TraitName)

const puts = S.NonEmptyArray(Trait)

export type SourceOperation = typeof SourceOperation.Type
export const SourceOperation = S.Union([
  S.Struct({
    note: JournalNote,
    removes: removes.pipe(S.optionalKey),
    puts
  }),
  S.Struct({
    note: JournalNote,
    removes,
    puts: puts.pipe(S.optionalKey)
  })
])

export type SourceChange = typeof SourceChange.Type
export const SourceChange = S.NonEmptyArray(SourceOperation).check(
  S.makeFilter(
    flow(
      Array.flatMap((v) => [...Array.map(v.puts ?? [], (v) => v.name), ...(v.removes ?? [])]),
      (names) => new Set(names).size === names.length
    ),
    { message: "Expected a change that puts or removes each trait at most once." }
  )
)
