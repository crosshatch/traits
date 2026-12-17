import { Schema as S } from "effect"

/** One way the project's setup keeps Traits from running. */
export type PreflightErrorReason = typeof PreflightErrorReason.Type
export const PreflightErrorReason = S.TaggedUnion({
  /** There is no configuration file at the path. */
  ConfigMissing: { path: S.String },
  /** The configuration file is not JSON or does not decode as a Traits configuration. */
  ConfigInvalid: { path: S.String, cause: S.instanceOf(S.SchemaError) },
  /** The lock file is not JSON or does not decode as a Traits lock. */
  LockInvalid: { path: S.String, cause: S.instanceOf(S.SchemaError) }
})
