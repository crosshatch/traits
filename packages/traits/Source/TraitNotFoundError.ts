import { Schema as S } from "effect"

import { TraitName } from "../Trait/TraitName.ts"

export class TraitNotFoundError extends S.TaggedError<TraitNotFoundError>()("TraitNotFoundError", {
  traitName: TraitName.annotateKey({ description: "The name that no trait has where it was looked for." })
}) {
  override get message() {
    return `There is no trait named ${this.traitName}.`
  }
}
