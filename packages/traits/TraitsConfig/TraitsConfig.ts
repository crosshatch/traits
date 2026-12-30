import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as S from "effect/Schema"

import { GitRoot } from "../Git/index.ts"
import { Threshold, GlobPatterns } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import { AgentConfig } from "./AgentConfig.ts"
import { FormatConfig } from "./FormatConfig.ts"
import { ModelConfig } from "./ModelConfig.ts"

/** The project's Traits configuration file. */
export type TraitsConfig = typeof TraitsConfig.Type
export const TraitsConfig = S.Struct({
  /** The JSON Schema editors validate the file against, such as ./node_modules/traits/traits.schema.json. */
  $schema: S.String.annotateKey({
    description: "The JSON Schema editors validate the file against, such as ./node_modules/traits/traits.schema.json."
  }).pipe(S.optionalKey),
  /** The models Traits asks, one for each role a model plays. */
  models: ModelConfig.annotateKey({ description: "The models Traits asks, one for each role a model plays." }),
  /** The agent preset or custom command for preludes, confirmation, trait drafting and fixes. */
  agent: AgentConfig.annotateKey({
    description: "The agent preset or custom command for preludes, confirmation, trait drafting and fixes."
  }).pipe(S.optionalKey),
  /** The formatter for the files Traits writes. Traits writes two-space JSON when omitted. */
  format: FormatConfig.annotateKey({
    description: "The formatter for the files Traits writes. Traits writes two-space JSON when omitted."
  }).pipe(S.optionalKey),
  elicitation: S.Literals(["agent", "form"])
    .annotateKey({
      description:
        "How explicit answers are collected. Agent has the calling agent ask the user. Form uses native MCP forms when the client supports them, and the agent otherwise. Defaults to agent."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed("agent" as const))),
  threshold: Threshold.Threshold.annotateKey({
    description:
      "Shared cutoffs for applicability and conformance. Scores from the lower cutoff up to but excluding the upper cutoff are uncertain. Equal cutoffs disable uncertainty. Defaults to [0.45, 0.55]."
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
  /** Project-relative globs for files and directories that are never checked. These win over include. They say nothing about which traits apply. */
  exclude: S.Array(GlobPatterns.GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs for files and directories that are never checked. These win over include. They say nothing about which traits apply."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Project-relative globs for files that are checked even when they hold more than 128 KiB, the size past which a file is otherwise left unchecked and reported. Add a file only when checking all of it is worth the cost. Use exclude for those that are not, such as lockfiles and generated files. */
  oversized: S.Array(GlobPatterns.GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs for files that are checked even when they hold more than 128 KiB, the size past which a file is otherwise left unchecked and reported. Add a file only when checking all of it is worth the cost. Use exclude for those that are not, such as lockfiles and generated files."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Project-relative globs for trait files and directories of them that are not applied, such as project.traits/experimental or std.traits/some-trait.md. These win over the rulings in traits-lock.json. A disabled trait file is still checked as a file unless exclude covers it. */
  disable: S.Array(GlobPatterns.GlobPattern)
    .annotateKey({
      description:
        "Project-relative globs for trait files and directories of them that are not applied, such as project.traits/experimental or std.traits/some-trait.md. These win over the rulings in traits-lock.json. A disabled trait file is still checked as a file unless exclude covers it."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([])))
}).annotate({ description: "Project configuration for Traits, stored in traits.json." })

/** The project configuration for the current operation. */
export class CurrentTraitsConfig extends Context.Service<CurrentTraitsConfig, TraitsConfig>()(
  "traits/TraitsConfig/TraitsConfig/CurrentTraitsConfig"
) {}

export const filename = "traits.json"

/** Where the configuration file belongs. */
export const path = Effect.gen(function* () {
  const { root } = yield* GitRoot
  return yield* Path.Path.useSync((path) => path.join(root, filename))
})

export const load = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const file = yield* path
  const content = yield* fs.readFileString(file)
  return yield* pipe(content, JsonString.decode(TraitsConfig))
}).pipe(Effect.withSpan("TraitsConfig.load"))

export const layer = Layer.effect(CurrentTraitsConfig, load)
