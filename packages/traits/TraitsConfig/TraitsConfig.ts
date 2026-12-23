import { Context, Effect, FileSystem, Layer, Path, pipe, Schema as S } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import { Threshold, GlobPatterns } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import { AgentConfig } from "./AgentConfig.ts"
import { ModelConfig } from "./ModelConfig.ts"

export type TraitsConfig = typeof TraitsConfig.Type
export const TraitsConfig = S.Struct({
  /** The JSON Schema editors validate the file against, such as ./node_modules/traits/traits.schema.json. */
  $schema: S.String.annotateKey({
    description: "The JSON Schema editors validate the file against, such as ./node_modules/traits/traits.schema.json."
  }).pipe(S.optionalKey),
  store: S.Struct({
    url: S.String.check(S.isPattern(/^https:\/\/[a-z0-9][a-z0-9.-]*(?::[0-9]+)?$/u)).annotateKey({
      description: "Trusted HTTPS origin of the repository cache, without a trailing slash."
    })
  })
    .annotateKey({ description: "Shared SQLite assessment cache. Assessments stay local when this setting is absent." })
    .pipe(S.optionalKey),
  /** The models Traits asks, one for each role a model plays. */
  models: ModelConfig.annotateKey({ description: "The models Traits asks, one for each role a model plays." }),
  /** The agent preset or custom command for preludes, confirmation, trait drafting and fixes. */
  agent: AgentConfig.annotateKey({
    description: "The agent preset or custom command for preludes, confirmation, trait drafting and fixes."
  }).pipe(S.optionalKey),
  elicitation: S.Literals(["auto", "client"])
    .annotateKey({
      description:
        "How explicit answers are collected. Auto uses native MCP forms when supported. Client always delegates to the calling agent."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed("auto" as const))),
  threshold: Threshold.Threshold.annotateKey({
    description:
      "Shared cutoffs for applicability and adherence. Scores from the lower cutoff up to but excluding the upper cutoff are inconclusive. Equal cutoffs disable uncertainty. Defaults to [0.45, 0.55]."
  }).pipe(S.withDecodingDefaultKey(Effect.succeed(Threshold.standard))),
  /** How many files are checked at once. Defaults to 8. */
  concurrency: S.Int.check(S.isGreaterThan(0))
    .annotateKey({ description: "How many files are checked at once. Defaults to 8." })
    .pipe(S.withDecodingDefaultKey(Effect.succeed(8))),
  /** Project-relative globs that narrow which files are checked, such as packages/core/** or docs/*.md. By default, Traits checks files Git tracks or would track outside submodules. Trait discovery is independent of include. */
  include: S.Array(GlobPatterns.GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs that narrow which files are checked, such as packages/core/** or docs/*.md. By default, Traits checks files Git tracks or would track outside submodules. Trait discovery is independent of include."
    })
    .pipe(S.optionalKey),
  /** Project-relative globs that add trait files from locations such as ignored directories or Git submodules. Traits recognizes Markdown directly inside directories whose names end in traits, and in *.trait.md files anywhere. These globs do not add check targets. */
  whitelist: S.Array(GlobPatterns.GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs that add trait files from locations such as ignored directories or Git submodules. Traits recognizes Markdown directly inside directories whose names end in traits, and in *.trait.md files anywhere. These globs do not add check targets."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Project-relative globs for files and directories to skip. These win over include and whitelist and apply regardless of gitignore settings. */
  exclude: S.Array(GlobPatterns.GlobPattern)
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

/** The project configuration for the current operation. */
export class CurrentTraitsConfig extends Context.Service<CurrentTraitsConfig, TraitsConfig>()(
  "traits/TraitsConfig/TraitsConfig/CurrentTraitsConfig"
) {}

export const filename = "traits.json"

/** Where the configuration file belongs. */
export const path = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const path = yield* Path.Path
  return path.join(root, filename)
})

export const load = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const file = yield* path
  const content = yield* fs.readFileString(file)
  return yield* pipe(content, JsonString.decode(TraitsConfig))
}).pipe(Effect.withSpan("TraitsConfig.load"))

export const layer = Layer.effect(CurrentTraitsConfig, load)
