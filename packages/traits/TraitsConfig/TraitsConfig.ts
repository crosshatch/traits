import { Effect, Schema as S } from "effect"

import { GlobPattern } from "../schema/GlobPatterns.ts"
import { AgentConfig } from "./AgentConfig.ts"
import { ModelConfig } from "./ModelConfig.ts"

export type TraitsConfig = typeof TraitsConfig.Type
export const TraitsConfig = S.Struct({
  /** The version of Traits this project was last written for. */
  version: S.SemVerFromString.annotateKey({ description: "The version of Traits this project was last written for." }),
  models: ModelConfig,
  /** The agent for preludes and edits. Choose opencode, claude, codex, or a custom command. */
  agent: AgentConfig.annotateKey({
    description: "The agent for preludes and edits. Choose opencode, claude, codex, or a custom command."
  }).pipe(S.optionalKey),
  /** Project-relative globs for files to skip regardless of gitignore settings. */
  exclude: S.Array(GlobPattern)
    .annotateKey({ description: "Project-relative globs for files to skip regardless of gitignore settings." })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Whether to respect .gitignore rules when selecting files. Defaults to true. */
  gitignore: S.Boolean.annotateKey({
    description: "Whether to respect .gitignore rules when selecting files. Defaults to true."
  }).pipe(S.withDecodingDefaultKey(Effect.succeed(true)))
}).annotate({ description: "Project configuration for Traits, stored in traits.json by default." })
