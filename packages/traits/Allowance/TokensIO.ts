import { Schema as S } from "effect"
import type { DecisionModel } from "effect/ai"

import { TokenCount } from "../schema/TokenCount.ts"
import { TokensIO } from "../schema/TokensIO.ts"

const isTokenCount = S.is(TokenCount)

/** Invalid provider counts use the same zero defaults as omitted counts. */
export const fromProvider = ({ inputTokens, outputTokens }: DecisionModel.DecisionUsage) =>
  TokensIO.makeEffect({
    ...(isTokenCount(inputTokens) && { input: inputTokens }),
    ...(isTokenCount(outputTokens) && { output: outputTokens })
  })
