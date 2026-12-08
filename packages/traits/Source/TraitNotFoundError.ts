import { Schema as S } from "effect"

import { TraitName } from "../Trait/TraitName.ts"
import { SourceName } from "./SourceName.ts"

export class TraitNotFoundError extends S.TaggedError<TraitNotFoundError>()("TraitNotFoundError", {
  trait: TraitName,
  source: SourceName.pipe(S.optionalKey)
}) {
  override get message() {
    return this.source === undefined
      ? `No source has a trait named ${this.trait}.`
      : `The source ${this.source} has no trait named ${this.trait}.`
  }
}
