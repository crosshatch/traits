import { Schema as S, Array, flow } from "effect"

import { JournalNote } from "./JournalRecord.ts"
import { Trait } from "../Trait/Trait.ts"
import { TraitName } from "../Trait/TraitName.ts"

const note = JournalNote.annotateKey({
  description: "What the operation does and why. It becomes the note of the journal record the source keeps for it."
})

const removes = S.NonEmptyArray(TraitName).annotateKey({
  description: `The traits to remove, by name. Each is one the source has when the change is made. None when omitted.`
})

const puts = S.NonEmptyArray(Trait).annotateKey({
  description: "The traits to add, or to put in place of the ones that have their names."
})

export type SourceOperation = typeof SourceOperation.Type
export const SourceOperation = S.Union([
  S.Struct({
    note,
    removes: removes.pipe(S.optionalKey),
    puts
  }),
  S.Struct({
    note,
    removes,
    puts: puts.pipe(S.optionalKey)
  })
]).annotate({
  description:
    "One thing a change does to a source's traits, with its own reason: an addition puts one trait, a deletion removes one, and a rename, a split, or a merge removes some and puts others. It puts or removes at least one trait. The source keeps one journal record for it, working out which traits it drew on and which it left from the puts and removes."
})

export type SourceChange = typeof SourceChange.Type
export const SourceChange = S.NonEmptyArray(SourceOperation)
  .check(
    S.makeFilter(
      flow(
        Array.flatMap((v) => [...Array.map(v.puts ?? [], (v) => v.name), ...(v.removes ?? [])]),
        (names) => new Set(names).size === names.length
      ),
      { message: "Expected a change that puts or removes each trait at most once." }
    )
  )
  .annotate({
    description:
      "A change an agent makes to a source's traits, as a whole or not at all: one or more operations, each recorded on its own. No trait is put or removed by more than one of them, so they have no order. It says what to do and not which revision to do it to, so it holds across a rebase. Once made, the source has one journal record for each of its operations."
  })
