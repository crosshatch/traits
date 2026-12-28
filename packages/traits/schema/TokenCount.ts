import { Schema as S } from "effect"

/** A nonnegative whole number of tokens. */
export type TokenCount = typeof TokenCount.Type
export const TokenCount = S.Natural.pipe(S.brand("traits/schema/TokenCount")).annotate({
  description: "A nonnegative whole number of tokens."
})
