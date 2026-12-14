import { Schema as S } from "effect"

import { Violation } from "./Violation.ts"

/** All violations found in one file. */
export type FileViolations = typeof FileViolations.Type
export const FileViolations = S.Struct({
  /** The file's path, relative to the workspace root. */
  path: S.String.annotateKey({ description: "The file's path, relative to the workspace root." }),
  violations: S.NonEmptyArray(Violation)
}).annotate({ description: "All violations found in one file." })
