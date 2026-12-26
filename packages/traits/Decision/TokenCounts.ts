import { Schema as S } from "effect"
import type { DecisionModel } from "effect/ai"

import { TokenCount, TokenCounts } from "../schema/index.ts"

/** Invalid provider counts use the same zero defaults as omitted counts. */
export const make = ({ inputTokens, outputTokens }: DecisionModel.DecisionUsage) =>
  TokenCounts.TokenCounts.makeEffect({
    ...(S.is(TokenCount)(inputTokens) && { input: inputTokens }),
    ...(S.is(TokenCount)(outputTokens) && { output: outputTokens })
  })
