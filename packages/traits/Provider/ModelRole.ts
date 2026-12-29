import { Schema as S } from "effect"

/** What a configured model is used for. */
export type ModelRole = typeof ModelRole.Type
export const ModelRole = S.Literals(["decision", "embedding"])
