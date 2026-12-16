import { Schema as S } from "effect"

/** A zero-based UTF-16 code unit offset in the original source. */
export type Offset = typeof Offset.Type
export const Offset = S.Int.check(S.isGreaterThanOrEqualTo(0))
  .pipe(S.brand("traits/schema/Offset"))
  .annotate({ description: "A zero-based UTF-16 code unit offset." })
