import { Schema as S } from "effect"

import { WorkspacePath } from "./WorkspacePath.ts"

/** A workspace file and its content. */
export type Input = typeof Input.Type
export const Input = S.Struct({
  path: WorkspacePath,
  content: S.String
})
