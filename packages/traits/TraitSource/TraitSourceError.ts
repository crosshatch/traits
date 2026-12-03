import { Schema as S } from "effect"

export class NoSuchSourceVersionError extends S.TaggedError<NoSuchSourceVersionError>()(
  "NoSuchSourceVersionError",
  {}
) {}

export class NoSuchTraitError extends S.TaggedError<NoSuchTraitError>()("NoSuchTraitError", {}) {}
