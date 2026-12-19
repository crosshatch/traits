import { Schema as S } from "effect"

/** One way the project's setup keeps Traits from running. */
export type PreflightErrorReason = typeof PreflightErrorReason.Type
export const PreflightErrorReason = S.TaggedUnion({
  /** There is no configuration file at the path. */
  ConfigMissing: { path: S.String },
  /** There is no configuration file at the path, and the module that configured an earlier release is at legacy. */
  ConfigLegacy: { path: S.String, legacy: S.String },
  /** The configuration file is not JSON or does not decode as a Traits configuration. */
  ConfigInvalid: { path: S.String, cause: S.instanceOf(S.SchemaError) },
  /** The environment lacks variables that the credentials of the configured decision model's provider are read from. */
  CredentialsMissing: { path: S.String, provider: S.String, variables: S.Array(S.String) },
  /** The state file is not JSON or does not decode as a Traits state. */
  StateInvalid: { path: S.String, cause: S.instanceOf(S.SchemaError) },
  /** The trait files at the workspace-relative paths carry frontmatter that only an earlier release read. */
  TraitsLegacy: { paths: S.NonEmptyArray(S.String) }
})
