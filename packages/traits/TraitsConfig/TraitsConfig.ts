import { Effect, Schema as S } from "effect"

import { GlobPattern } from "../schema/GlobPatterns.ts"
import { AgentConfig } from "./AgentConfig.ts"
import { ModelConfig } from "./ModelConfig.ts"

export type TraitsConfig = typeof TraitsConfig.Type
export const TraitsConfig = S.Struct({
  /** The JSON Schema editors validate the file against, such as ./node_modules/traits/traits.schema.json. */
  $schema: S.String.annotateKey({
    description: "The JSON Schema editors validate the file against, such as ./node_modules/traits/traits.schema.json."
  }).pipe(S.optionalKey),
  /** The models Traits asks, one for each role a model plays. */
  models: ModelConfig.annotateKey({ description: "The models Traits asks, one for each role a model plays." }),
  /** The agent for preludes and edits. Choose opencode, claude, codex, grok, copilot, or a custom command. */
  agent: AgentConfig.annotateKey({
    description: "The agent for preludes and edits. Choose opencode, claude, codex, grok, copilot, or a custom command."
  }).pipe(S.optionalKey),
  /** Project-relative globs for files to select even though the default selection leaves them out, such as the files of a Git submodule. By default the files Git tracks or would track in this repository are selected, which leaves out the contents of submodules. */
  whitelist: S.Array(GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs for files to select even though the default selection leaves them out, such as the files of a Git submodule. By default the files Git tracks or would track in this repository are selected, which leaves out the contents of submodules."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Project-relative globs for files to skip. These win over whitelist and apply regardless of gitignore settings. */
  exclude: S.Array(GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs for files to skip. These win over whitelist and apply regardless of gitignore settings."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Whether to leave out files that .gitignore rules ignore, unless whitelist selects them. Defaults to true. */
  gitignore: S.Boolean.annotateKey({
    description:
      "Whether to leave out files that .gitignore rules ignore, unless whitelist selects them. Defaults to true."
  }).pipe(S.withDecodingDefaultKey(Effect.succeed(true)))
}).annotate({ description: "Project configuration for Traits, stored in traits.json by default." })
