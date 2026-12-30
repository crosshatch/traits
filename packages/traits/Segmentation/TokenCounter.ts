import { createRequire } from "node:module"

import * as Context from "effect/Context"
import type * as Encoding from "gpt-tokenizer/encoding/o200k_base"

export class TokenCounter extends Context.Reference<{
  readonly fits: (text: string, limit: number) => boolean
  readonly count: (text: string) => number
}>("traits/Segmentation/TokenCounter", {
  defaultValue: () => {
    const load = createRequire(import.meta.url)
    let encoding: typeof Encoding | undefined
    const tokenizer = (): typeof Encoding => (encoding ??= load("gpt-tokenizer/encoding/o200k_base") as typeof Encoding)
    // Treat special-token spellings in source code as ordinary text.
    const options = { disallowedSpecial: new Set<string>() }

    return {
      fits: (text, limit) => tokenizer().isWithinTokenLimit(text, limit, options) !== false,
      count: (text) => tokenizer().countTokens(text, options)
    }
  }
}) {}
