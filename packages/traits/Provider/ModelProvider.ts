import * as S from "effect/Schema"

/** A service that models are reached through. */
export type ModelProvider = typeof ModelProvider.Type
export const ModelProvider = S.Literals(["openai", "openrouter", "cloudflare"])
