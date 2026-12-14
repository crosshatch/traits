import { Cause, Context, Schema as S, type Stream } from "effect"
import { CliError } from "effect/cli"

import * as Trait from "./Trait.ts"

export class TraitResolver extends Context.Service<
  TraitResolver,
  {
    readonly resolveTraits: (name: ReadonlyArray<Trait.TraitName>) => Stream.Stream<Trait.Trait, ResolveTraitError>
  }
>()("traits/TraitResolver") {}

export class ResolveTraitError extends S.TaggedError<ResolveTraitError>()("ResolveTraitError", {
  traitName: Trait.TraitName,
  cause: S.Defect()
}) {
  override get message() {
    return `The trait ${this.traitName} could not be resolved.`
  }
  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}
