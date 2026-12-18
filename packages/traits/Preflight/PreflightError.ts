import { Array, pipe, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { TraitsConfig } from "../TraitsConfig/index.ts"
import { TraitsState } from "../TraitsState/index.ts"
import * as JsonSchema from "../util/JsonSchema.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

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
          ConfigInvalid: ({ path, cause }) =>
            `The Traits configuration at ${path} is invalid.\n\n${cause.message}\n\nCorrect it to conform to this JSON Schema, changing nothing else:\n\n${JsonSchema.make(TraitsConfig, "Traits configuration")}`,
          CredentialsMissing: ({ path, provider, variables }) =>
            `The decision model in ${path} is served by ${provider}, whose credentials are read from environment variables that are not set: ${Array.join(variables, ", ")}. Ask the user to set them in the environment Traits is started from, without sharing the values with you.`,
          Outdated: ({ current, latest }) =>
            `Traits ${current} is running, and ${latest} has been released. Update the traits package to ${latest} with the project's package manager before doing anything else. If Traits runs as an MCP server, then ask the user to restart it, since the running server stays on ${current} until they do.`,
          StateInvalid: ({ path, cause }) =>
            `The Traits state at ${path} is invalid.\n\n${cause.message}\n\nCorrect it to conform to this JSON Schema. Keep every entry that is already valid, remove any that cannot be corrected, and never write an assessment yourself. Deleting the file is always safe, and costs only the reassessment of what it recorded.\n\n${JsonSchema.make(TraitsState, "Traits state")}`
        })
      ),
      Array.join("\n\n")
    )
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}
