import { Context, Effect, FileSystem, Path, Schema as S } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import { GlobPattern } from "../schema/GlobPatterns.ts"
import { Threshold } from "../schema/Threshold.ts"
import * as JsonString from "../util/JsonString.ts"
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
  /** The probability, from 0 to 1, at or above which a trait applies to what is checked, and below which its assertion counts as violated. Defaults to 0.5. */
  threshold: Threshold.annotateKey({
    description:
      "The probability, from 0 to 1, at or above which a trait applies to what is checked, and below which its assertion counts as violated. Defaults to 0.5."
  }).pipe(S.withDecodingDefaultKey(Effect.succeed(0.5))),
  /** How many files are checked at once. Defaults to 8. */
  concurrency: S.Int.check(S.isGreaterThan(0))
    .annotateKey({ description: "How many files are checked at once. Defaults to 8." })
    .pipe(S.withDecodingDefaultKey(Effect.succeed(8))),
  /** Project-relative globs that narrow what is selected to the files and directories they match, such as packages/core/** or docs/*.md. When omitted, every file Git tracks or would track in this repository is selected, which leaves out the contents of submodules. The selected files are checked, and the traits among them are the ones they are checked against. */
  include: S.Array(GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs that narrow what is selected to the files and directories they match, such as packages/core/** or docs/*.md. When omitted, every file Git tracks or would track in this repository is selected, which leaves out the contents of submodules. The selected files are checked, and the traits among them are the ones they are checked against."
    })
    .pipe(S.optionalKey),
  /** Project-relative globs for places to take traits from even though the selection leaves them out, such as node_modules/@acme/conventions/**. Only the trait files they match are added: those directly inside a directory whose name ends in traits, and those named *.trait.md. Nothing they match is checked. */
  whitelist: S.Array(GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs for places to take traits from even though the selection leaves them out, such as node_modules/@acme/conventions/**. Only the trait files they match are added: those directly inside a directory whose name ends in traits, and those named *.trait.md. Nothing they match is checked."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Project-relative globs for files and directories to skip. These win over include and whitelist and apply regardless of gitignore settings. */
  exclude: S.Array(GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs for files and directories to skip. These win over include and whitelist and apply regardless of gitignore settings."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Whether to leave out files that .gitignore rules ignore, apart from the traits whitelist adds. Defaults to true. */
  gitignore: S.Boolean.annotateKey({
    description:
      "Whether to leave out files that .gitignore rules ignore, apart from the traits whitelist adds. Defaults to true."
  }).pipe(S.withDecodingDefaultKey(Effect.succeed(true)))
}).annotate({ description: "Project configuration for Traits, stored in traits.json." })

/** The configuration that preflight read and checked. */
export class CurrentTraitsConfig extends Context.Service<CurrentTraitsConfig, TraitsConfig>()(
  "traits/TraitsConfig/CurrentTraitsConfig"
) {}

export const filename = "traits.json"

export const load = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const content = yield* fs.readFileString(path.join(root, filename))
  return yield* JsonString.decode(TraitsConfig)(content)
}).pipe(Effect.withSpan("TraitsConfig.load"))
