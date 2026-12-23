import { Schema as S } from "effect"

import { Checks } from "../schema/index.ts"

/** The strategy owns the schemas for its workspace scope and query parameters. */
export type RetrievalRequest = typeof RetrievalRequest.Type
export const RetrievalRequest = S.Struct({
  strategy: S.String.check(Checks.isNonBlankPattern),
  scope: S.JsonObject,
  parameters: S.JsonObject
})
