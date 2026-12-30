import * as S from "effect/Schema"
import * as VariantSchema from "effect/schema/VariantSchema"

import { FilePin, GitCommitHash, Input, Reason } from "../schema/index.ts"
import { Trait } from "../Trait/index.ts"
import { directory } from "./CommonFields.ts"

/** A new trait definition and the directory to save it in. */
export type TraitDraft = typeof TraitDraft.Type
export const TraitDraft = S.Struct({ directory, trait: Trait })

/** A trait definition that replaces existing traits, saved beside them unless a directory is given. */
export type TraitReplacement = typeof TraitReplacement.Type
export const TraitReplacement = S.Struct({ directory: directory.pipe(S.optionalKey), trait: Trait }).annotate({
  identifier: "TraitReplacement"
})

const V = VariantSchema.make({
  variants: ["applied", "recorded"],
  defaultVariant: "recorded"
})

const Files = V.Field({ applied: S.Array(Input), recorded: S.Array(FilePin.FilePin) })

const Definition = V.Struct({
  before: Files,
  after: Files,
  reason: Reason,
  gitHead: GitCommitHash.pipe(S.optionalKey),
  timestamp: S.DateTimeUtcFromString.pipe(V.FieldOnly(["recorded"]))
})

/** A change already written to the trait files and not yet recorded in the journal. */
export type AppliedEvolution = typeof AppliedEvolution.Type
export const AppliedEvolution = V.extract(Definition, "applied")

/** A change to trait files as the journal records it, with the versions it replaced and produced and when it happened. */
export type RecordedEvolution = typeof RecordedEvolution.Type
export const RecordedEvolution = V.extract(Definition, "recorded")
