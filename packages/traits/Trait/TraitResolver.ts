import { Cause, Context, Schema as S, type Stream } from "effect"
import { CliError } from "effect/cli"

import type { ResolvedTrait } from "./ResolvedTrait.ts"
import * as Trait from "./Trait.ts"

export class TraitResolver extends Context.Service<
  TraitResolver,
  {
    readonly resolveTraits: (
      names: ReadonlyArray<Trait.TraitName>
    ) => Stream.Stream<ResolvedTrait, TraitResolutionError>
  }
>()("traits/Trait/TraitResolver") {}

export class TraitResolutionError extends S.TaggedError<TraitResolutionError>()("TraitResolutionError", {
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
