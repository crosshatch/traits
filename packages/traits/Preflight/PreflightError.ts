import { Array, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { TraitsConfig } from "../TraitsConfig/index.ts"
import * as JsonSchema from "../util/JsonSchema.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

/** The project's setup has to be fixed before Traits can run. The message says how, for an agent to act on. */
export class PreflightError extends S.TaggedError<PreflightError>()("PreflightError", {
  reason: PreflightErrorReason
}) {
  override readonly [Runtime.errorExitCode] = 3
  override get message() {
    return PreflightErrorReason.match(this.reason, {
      ConfigMissing: ({ path }) =>
        `There is no Traits configuration at ${path}. If migrating an existing project, follow "Coming from an earlier release" in node_modules/traits/docs/SETUP.md. Otherwise, create it as JSON that conforms to this JSON Schema, asking the user for any value you cannot determine:\n\n${JsonSchema.make(TraitsConfig, "Traits configuration")}`,
      ConfigInvalid: ({ path, cause }) =>
        `The Traits configuration at ${path} is invalid.\n\n${cause.message}\n\nCorrect it to conform to this JSON Schema, changing nothing else:\n\n${JsonSchema.make(TraitsConfig, "Traits configuration")}`,
      CredentialsMissing: ({ path, provider, variables }) =>
        `The decision model in ${path} is served by ${provider}, whose credentials are read from environment variables that are not set: ${Array.join(variables, ", ")}. Ask the user to set them in the environment Traits is started from, or in a .env file at the project root, without sharing the values with you. If Traits runs as an MCP server, then ask the user to restart it afterwards.`
    })
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}
