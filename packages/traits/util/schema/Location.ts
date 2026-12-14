import { Schema as S } from "effect"

export type Location = typeof Location.Type
export const Location = S.Struct({
  /** The first line the check covers. */
  start: S.Int.annotateKey({ description: "The first line the check covers." }),
  /** The last line the check covers. */
  end: S.Int.annotateKey({ description: "The last line the check covers." })
}).annotateKey({
  description: "TODO."
})
