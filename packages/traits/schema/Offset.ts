import { Schema as S } from "effect"

import { NonNegativeInt } from "./NonNegativeInt.ts"

/** A zero-based UTF-16 code unit offset in the original source. */
export type Offset = typeof Offset.Type
export const Offset = NonNegativeInt.pipe(S.brand("traits/schema/Offset")).annotate({
  description: "A zero-based UTF-16 code unit offset."
})
