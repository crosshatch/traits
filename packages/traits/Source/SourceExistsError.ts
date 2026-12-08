import { Schema as S } from "effect"

import { SourceName } from "./SourceName.ts"

export class SourceExistsError extends S.TaggedError<SourceExistsError>()("SourceExistsError", {
  source: SourceName
}) {
  override get message() {
    return `There is already a source named ${this.source}.`
  }
}
