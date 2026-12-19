import { Context } from "effect"
import { countTokens, isWithinTokenLimit } from "gpt-tokenizer/encoding/o200k_base"

export class TokenCounter extends Context.Reference<{
  readonly fits: (text: string, limit: number) => boolean
  readonly count: (text: string) => number
}>("traits/Segmentation/TokenCounter", {
  defaultValue: () => {
    // Treat special-token spellings in source code as ordinary text.
    const options = { disallowedSpecial: new Set<string>() }

    return {
      fits: (text, limit) => isWithinTokenLimit(text, limit, options) !== false,
      count: (text) => countTokens(text, options)
    }
  }
}) {}
