import type * as DecisionModel from "effect/ai/DecisionModel"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import { TokenCount } from "./TokenCount.ts"

const count = TokenCount.pipe(S.withConstructorDefault(Effect.succeed(0)))

/** Input and output token counts reported by the decision model. */
export type TokenCounts = typeof TokenCounts.Type
export const TokenCounts = S.Struct({ input: count, output: count })

export const add = (a: TokenCounts, b: TokenCounts) =>
  pipe({ input: a.input + b.input, output: a.output + b.output }, S.decodeEffect(TokenCounts))

/** Invalid provider counts use the same zero defaults as omitted counts. */
export const fromUsage = ({ inputTokens, outputTokens }: DecisionModel.DecisionUsage) =>
  TokenCounts.makeEffect({
    ...(S.is(TokenCount)(inputTokens) && { input: inputTokens }),
    ...(S.is(TokenCount)(outputTokens) && { output: outputTokens })
  })
