import * as Array from "effect/Array"
import * as S from "effect/Schema"

import { DatabaseError } from "../Database/index.ts"
import { ModelRole } from "../Provider/index.ts"
import { TraitResolutionError } from "../Trait/index.ts"
import * as CauseUtil from "../util/CauseUtil.ts"

/** One thing about the project's setup that has to be fixed, or that the user should know. */
export type PreflightIssue = typeof PreflightIssue.Type
export const PreflightIssue = S.TaggedUnion({
  /** There is no configuration file at the path. */
  ConfigMissing: { path: S.String },
  /** The configuration file is not JSON or does not decode as a Traits configuration. */
  ConfigInvalid: { path: S.String, cause: S.instanceOf(S.SchemaError) },
  /** The lock file is not JSON or does not decode as rulings. */
  LockInvalid: { path: S.String, cause: S.instanceOf(S.SchemaError) },
  /** The environment lacks variables that the credentials of a configured model's provider are read from. */
  CredentialsMissing: {
    path: S.String,
    role: ModelRole,
    provider: S.String,
    variables: S.Array(S.String)
  },
  /** A local database could not be opened or does not hold the current schema. */
  DatabaseUnusable: { cause: DatabaseError },
  /** Git does not ignore the local database files. */
  DatabaseNotIgnored: {},
  /** A trait file does not parse as a trait. */
  TraitInvalid: { cause: TraitResolutionError },
  /** Trait files have frontmatter fields that only earlier releases read. */
  TraitsOutdated: { paths: S.NonEmptyArray(S.String) },
  /** Patterns of disable in the configuration cover no trait file. */
  DisableUnmatched: { patterns: S.NonEmptyArray(S.String) },
  /** No agent is configured, and the use needs one. */
  AgentUnconfigured: { use: S.String },
  /** The configured agent's command was not found. Without a use, nothing requested needs the agent yet. */
  AgentNotExecutable: { command: S.String, use: S.String.pipe(S.optionalKey) }
})

/** What is wrong and how to fix it, for an agent to act on or pass on to the user. */
export const describe: (issue: PreflightIssue) => string = PreflightIssue.match({
  ConfigMissing: (configMissing) =>
    `There is no Traits configuration at ${configMissing.path}. If migrating an existing project, follow "Coming from an earlier release" in node_modules/traits/SETUP.md. Otherwise, create it as JSON that conforms to the JSON Schema in node_modules/traits/traits.schema.json, asking the user for any value you cannot determine.`,
  ConfigInvalid: (configInvalid) =>
    `The Traits configuration at ${configInvalid.path} is invalid.\n\n${configInvalid.cause.message}\n\nCorrect it to conform to the JSON Schema in node_modules/traits/traits.schema.json, changing nothing else.`,
  LockInvalid: (lockInvalid) =>
    `The rulings on traits from outside the project at ${lockInvalid.path} are invalid.\n\n${lockInvalid.cause.message}\n\nRestore the file from Git, or delete it and ask the user to review acquired traits again.`,
  CredentialsMissing: (credentialsMissing) =>
    `The ${credentialsMissing.role} model in ${credentialsMissing.path} is served by ${credentialsMissing.provider}, whose credentials are read from environment variables that are not set: ${Array.join(credentialsMissing.variables, ", ")}. Ask the user to set them in the environment Traits is started from, or in a .env file at the project root, without sharing the values with you. If Traits runs as an MCP server, then ask the user to restart it afterwards.`,
  DatabaseUnusable: (databaseUnusable) =>
    `${databaseUnusable.cause.message}\n\nCheck the file's permissions and follow "Check the local databases" in node_modules/traits/SETUP.md. If Traits runs as an MCP server, then ask the user to restart it afterwards, since its tools stay unavailable until it can open the database.`,
  DatabaseNotIgnored: () =>
    "Add /traits.sqlite and /traits.sqlite-* to the root .gitignore and ensure the database files are untracked.",
  TraitInvalid: ({ cause }) => `The trait at ${cause.path} is invalid: ${CauseUtil.rootMessage(cause.cause)}`,
  TraitsOutdated: (traitsOutdated) =>
    `These traits are in the format of an earlier release: ${Array.join(traitsOutdated.paths, ", ")}. Follow "Coming from an earlier release" in node_modules/traits/SETUP.md to rewrite their frontmatter.`,
  DisableUnmatched: (disableUnmatched) =>
    `No trait file matches ${Array.join(disableUnmatched.patterns, ", ")} in disable of traits.json, so a trait meant to be off may be on. Correct the patterns or remove them. Run traits list traits to see the trait files.`,
  AgentUnconfigured: (agentUnconfigured) =>
    `${agentUnconfigured.use} needs an agent, and none is configured. Set agent in traits.json.`,
  AgentNotExecutable: ({ command, use }) =>
    `${use === undefined ? "The configured agent cannot run" : `${use} needs the configured agent, which cannot run`}: ${command} is not an executable file on PATH. Install it or correct agent in traits.json.`
})
