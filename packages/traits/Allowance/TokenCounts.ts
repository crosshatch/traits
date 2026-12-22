import { Schema as S } from "effect"
import type { DecisionModel } from "effect/ai"

import { TokenCount, TokenCounts } from "../schema/index.ts"

const isTokenCount = S.is(TokenCount)

/** Invalid provider counts use the same zero defaults as omitted counts. */
export const make = ({ inputTokens, outputTokens }: DecisionModel.DecisionUsage) =>
  TokenCounts.TokenCounts.makeEffect({
    ...(isTokenCount(inputTokens) && { input: inputTokens }),
    ...(isTokenCount(outputTokens) && { output: outputTokens })
  })
