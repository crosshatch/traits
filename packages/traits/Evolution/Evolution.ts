import { Schema as S } from "effect"
import * as VariantSchema from "effect/schema/VariantSchema"

import { FilePin, GitCommitHash, Input, Reason } from "../schema/index.ts"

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

export type RecordedEvolution = typeof RecordedEvolution.Type
export const RecordedEvolution = V.extract(Definition, "recorded")
