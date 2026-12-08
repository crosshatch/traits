import { Schema as S } from "effect"

import { SourceName } from "./SourceName.ts"

export class SourceReadOnlyError extends S.TaggedError<SourceReadOnlyError>()("SourceReadOnlyError", {
  source: SourceName
}) {
  override get message() {
    return `The source ${this.source} does not take changes; change its traits in its repository instead.`
  }
}
