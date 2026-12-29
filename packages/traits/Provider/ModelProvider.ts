import { Schema as S } from "effect"

/** A service that models are reached through. */
export type ModelProvider = typeof ModelProvider.Type
export const ModelProvider = S.Literals(["openai", "openrouter", "cloudflare"])

/** Whether each provider reports what a request cost, which a USD limit needs to cap its spending. */
export const reportsCost = {
  openai: false,
  openrouter: true,
  cloudflare: false
} satisfies Record<ModelProvider, boolean>
