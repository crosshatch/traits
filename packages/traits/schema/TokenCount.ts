import { Schema as S } from "effect"

import { NonNegativeInt } from "./NonNegativeInt.ts"

/** A nonnegative whole number of tokens. */
export type TokenCount = typeof TokenCount.Type
export const TokenCount = NonNegativeInt.pipe(S.brand("traits/schema/TokenCount")).annotate({
  description: "A nonnegative whole number of tokens."
})
