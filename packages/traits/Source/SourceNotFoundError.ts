import { Schema as S } from "effect"

import { SourceName } from "./SourceName.ts"

export class SourceNotFoundError extends S.TaggedError<SourceNotFoundError>()("SourceNotFoundError", {
  source: SourceName
}) {
  override get message() {
    return `There is no source named ${this.source}.`
  }
}
