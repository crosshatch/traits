import * as S from "effect/Schema"

import { atLeastOne, WorkspacePath } from "../schema/index.ts"
import { IncompleteCheck } from "./IncompleteCheck.ts"
import { Suspicion } from "./Suspicion.ts"

/** Everything to act on or know about one file. */
export type FileFindings = typeof FileFindings.Type
export const FileFindings = atLeastOne(
  { suspicions: S.NonEmptyArray(Suspicion), incomplete: S.NonEmptyArray(IncompleteCheck) },
  {
    /** The file's path, relative to the workspace root. */
    path: WorkspacePath
  }
).annotate({ identifier: "FileFindings", description: "Everything to act on or know about one file." })
