import * as Context from "effect/Context"
import * as Effect from "effect/Effect"

export interface Counter {
  readonly fits: (text: string, limit: number) => boolean
  readonly count: (text: string) => number
}

/** An effect, so that the tokenizer's large vocabulary is loaded only once there is text to count. */
export class TokenCounter extends Context.Reference<Effect.Effect<Counter>>("traits/Segmentation/TokenCounter", {
  defaultValue: () => {
    // Treat special-token spellings in source code as ordinary text.
    const options = { disallowedSpecial: new Set<string>() }

    return Effect.promise(() => import("gpt-tokenizer/encoding/o200k_base")).pipe(
      Effect.map((encoding) => ({
        fits: (text, limit) => encoding.isWithinTokenLimit(text, limit, options) !== false,
        count: (text) => encoding.countTokens(text, options)
      }))
    )
  }
}) {}
