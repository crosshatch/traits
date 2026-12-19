import { Schema as S } from "effect"

import { WorkspacePath } from "../schema/WorkspacePath.ts"

export type Input = typeof Input.Type
export const Input = S.Struct({
  path: WorkspacePath,
  content: S.String
})
