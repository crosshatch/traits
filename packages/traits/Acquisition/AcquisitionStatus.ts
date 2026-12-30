import * as Array from "effect/Array"
import * as S from "effect/Schema"

import { WorkspacePath } from "../schema/index.ts"
import { Candidate } from "./Candidate.ts"

/** Where every trait file from outside the project's own files stands: given a ruling, awaiting one, unreadable, or removed. */
export type AcquisitionStatus = typeof AcquisitionStatus.Type
export const AcquisitionStatus = S.Struct({
  enabled: S.Array(WorkspacePath).annotateKey({
    description: "The trait files that are checked against, which hold the definitions that were enabled."
  }),
  disabled: S.Array(WorkspacePath).annotateKey({
    description: "The trait files that were turned down and still hold the definitions that were disabled."
  }),
  pending: S.Array(Candidate).annotateKey({
    description: "The trait files whose current definitions have no ruling, which are not checked against."
  }),
  unreadable: S.Array(WorkspacePath).annotateKey({
    description:
      "The trait files with a ruling that no longer parse as traits, or that are missing along with the place they came from, such as those of a submodule that has not been fetched."
  }),
  removed: S.Array(WorkspacePath).annotateKey({
    description:
      "The trait files whose rulings no longer apply: those gone from a place that is still there, such as a trait a package dropped, and those that have become the project's own files. A review drops their rulings from the configuration."
  })
})

/** Whether anything is left to review or repair before the rulings cover every trait file found. */
export const isSettled = (acquisitionStatus: AcquisitionStatus) =>
  Array.isReadonlyArrayEmpty(acquisitionStatus.pending) &&
  Array.isReadonlyArrayEmpty(acquisitionStatus.unreadable) &&
  Array.isReadonlyArrayEmpty(acquisitionStatus.removed)
