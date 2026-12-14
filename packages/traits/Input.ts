import { Schema as S } from "effect"

export type Input = typeof Input.Type
export const Input = S.Struct({
  path: S.String,
  content: S.String
})
