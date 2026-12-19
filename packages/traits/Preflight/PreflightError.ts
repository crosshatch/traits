import { Array, pipe, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { TraitsConfig } from "../TraitsConfig/index.ts"
import { TraitsState } from "../TraitsState/index.ts"
import { bullets } from "../util/bullets.ts"
import * as JsonSchema from "../util/JsonSchema.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

const migration =
  'the "Coming from an earlier release" section of docs/SETUP.md in the installed traits package, which is usually at node_modules/traits/docs/SETUP.md'

/** The project's setup has to be fixed before Traits can run. The message says how, for an agent to act on. */
export class PreflightError extends S.TaggedError<PreflightError>()("PreflightError", {
  reasons: S.NonEmptyArray(PreflightErrorReason)
}) {
  override readonly [Runtime.errorExitCode] = 3
  override get message() {
    return pipe(
      this.reasons,
      Array.map(
        PreflightErrorReason.match({
          ConfigMissing: ({ path }) =>
            `There is no Traits configuration at ${path}. Create it as JSON that conforms to this JSON Schema, asking the user for any value you cannot determine:\n\n${JsonSchema.make(TraitsConfig, "Traits configuration")}`,
          ConfigLegacy: ({ path, legacy }) =>
            `There is no Traits configuration at ${path}, and ${legacy} configured an earlier release of Traits, which nothing reads any more. Follow ${migration}, which says what to carry over from it.`,
          ConfigInvalid: ({ path, cause }) =>
            `The Traits configuration at ${path} is invalid.\n\n${cause.message}\n\nCorrect it to conform to this JSON Schema, changing nothing else:\n\n${JsonSchema.make(TraitsConfig, "Traits configuration")}`,
          CredentialsMissing: ({ path, provider, variables }) =>
            `The decision model in ${path} is served by ${provider}, whose credentials are read from environment variables that are not set: ${Array.join(variables, ", ")}. Ask the user to set them in the environment Traits is started from, or in a .env file at the project root, without sharing the values with you. If Traits runs as an MCP server, then ask the user to restart it afterwards.`,
          StateInvalid: ({ path, cause }) =>
            `The Traits state at ${path} is invalid.\n\n${cause.message}\n\nCorrect it to conform to this JSON Schema. Keep every entry that is already valid, remove any that cannot be corrected, and never write an assessment yourself. Deleting the file is always safe, and costs only the reassessment of what it recorded.\n\n${JsonSchema.make(TraitsState, "Traits state")}`,
          TraitsLegacy: ({ paths }) =>
            `These traits were written for an earlier release of Traits, and cannot be read until their frontmatter is rewritten:\n\n${bullets(paths)}\n\nFollow ${migration}, which says how to rewrite them.`
        })
      ),
      Array.join("\n\n")
    )
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}
