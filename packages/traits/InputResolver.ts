import { Cause, Context, Schema as S, type Stream } from "effect"
import { CliError } from "effect/cli"

import type { Input } from "./Input.ts"

export class InputResolver extends Context.Service<
  InputResolver,
  {
    readonly resolveInputs: (paths: ReadonlyArray<string>) => Stream.Stream<Input, ResolveInputError>
  }
>()("traits/InputResolver") {}

export class ResolveInputError extends S.TaggedError<ResolveInputError>()("ResolveInputError", {
  cause: S.Defect()
}) {
  override get message() {
    return "The files to check could not be resolved."
  }
  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}
