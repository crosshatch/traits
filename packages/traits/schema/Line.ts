import { Schema as S } from "effect"

/** A file line number, counted from 1. */
export type Line = typeof Line.Type
export const Line = S.Int.check(S.isGreaterThan(0))
  .pipe(S.brand("traits/schema/Line"))
  .annotate({ description: "A file line number, counted from 1." })
