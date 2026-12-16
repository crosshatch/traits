import { Cause, Context, Schema as S, type Stream } from "effect"
import { CliError } from "effect/cli"

import type { GlobPattern } from "../schema/GlobPatterns.ts"
import type { Input } from "./Input.ts"

export class InputResolver extends Context.Service<
  InputResolver,
  {
    readonly resolveInputs: (patterns: ReadonlyArray<GlobPattern>) => Stream.Stream<Input, InputResolutionError>
  }
>()("traits/Input/InputResolver") {}

export class InputResolutionError extends S.TaggedError<InputResolutionError>()("InputResolutionError", {
  path: S.String,
  cause: S.Defect()
}) {
  override get message() {
    return `The file ${this.path} could not be resolved.`
  }
  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}
