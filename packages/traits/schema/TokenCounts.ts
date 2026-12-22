import { Effect, Schema as S } from "effect"

import { TokenCount } from "./TokenCount.ts"

const count = TokenCount.pipe(S.withConstructorDefault(Effect.succeed(0)))

/** Input and output token counts reported by the decision model. */
export type TokenCounts = typeof TokenCounts.Type
export const TokenCounts = S.Struct({ input: count, output: count })

export const add = Effect.fnUntraced(function* (a: TokenCounts, b: TokenCounts) {
  const input = yield* TokenCount.makeEffect(a.input + b.input)
  const output = yield* TokenCount.makeEffect(a.output + b.output)
  return { input, output } satisfies TokenCounts
})
