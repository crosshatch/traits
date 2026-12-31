import * as Context from "effect/Context"
import * as Effect from "effect/Effect"

export class TokenCounter extends Context.Reference<{
  readonly fits: (text: string, limit: number) => Effect.Effect<boolean>
  readonly count: (text: string) => Effect.Effect<number>
}>("traits/Segmentation/TokenCounter", {
  defaultValue: () => {
    // The vocabulary is large, so load it only once there is text to count.
    const tokenizer = Effect.promise(() => import("gpt-tokenizer/encoding/o200k_base"))
    // Treat special-token spellings in source code as ordinary text.
    const options = { disallowedSpecial: new Set<string>() }

    return {
      fits: (text, limit) =>
        Effect.map(tokenizer, ({ isWithinTokenLimit }) => isWithinTokenLimit(text, limit, options) !== false),
      count: (text) => Effect.map(tokenizer, ({ countTokens }) => countTokens(text, options))
    }
  }
}) {}
