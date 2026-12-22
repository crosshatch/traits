import { Schema as S } from "effect"
import type { DecisionModel } from "effect/ai"

import { TokenCount } from "../schema/TokenCount.ts"
import { TokenCounts } from "../schema/TokenCounts.ts"

const isTokenCount = S.is(TokenCount)

/** Invalid provider counts use the same zero defaults as omitted counts. */
export const make = ({ inputTokens, outputTokens }: DecisionModel.DecisionUsage) =>
  TokenCounts.makeEffect({
    ...(isTokenCount(inputTokens) && { input: inputTokens }),
    ...(isTokenCount(outputTokens) && { output: outputTokens })
  })
