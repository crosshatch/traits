import { Effect, Schema as S } from "effect"
import type { DecisionModel } from "effect/ai"

import { TokenCount } from "../schema/TokenCount.ts"

const count = TokenCount.pipe(S.withConstructorDefault(Effect.succeed(0)))

/** Input and output token counts reported by the decision model. */
export type TokensIO = typeof TokensIO.Type
export const TokensIO = S.Struct({ input: count, output: count })

export const add = Effect.fnUntraced(function* (a: TokensIO, b: TokensIO) {
  const input = yield* TokenCount.makeEffect(a.input + b.input)
  const output = yield* TokenCount.makeEffect(a.output + b.output)
  return { input, output } satisfies TokensIO
})

const isTokenCount = S.is(TokenCount)

/** Invalid provider counts use the same zero defaults as omitted counts. */
export const fromProvider = ({ inputTokens, outputTokens }: DecisionModel.DecisionUsage) =>
  TokensIO.makeEffect({
    ...(isTokenCount(inputTokens) && { input: inputTokens }),
    ...(isTokenCount(outputTokens) && { output: outputTokens })
  })
