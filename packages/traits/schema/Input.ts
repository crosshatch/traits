import { Schema as S } from "effect"

import { WorkspacePath } from "./WorkspacePath.ts"

export type Input = typeof Input.Type
export const Input = S.Struct({
  path: WorkspacePath,
  content: S.String
})
