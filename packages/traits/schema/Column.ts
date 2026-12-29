import { Schema as S } from "effect"

/** A one-based column measured in UTF-16 code units. */
export type Column = typeof Column.Type
export const Column = S.Int.check(S.isGreaterThan(0))
  .pipe(S.brand("traits/schema/Column"))
  .annotate({ description: "A one-based column measured in UTF-16 code units." })
