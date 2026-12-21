import { Cause, Context, Effect, FileSystem, Layer, Path, pipe, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { GitRoot } from "../Git/GitRoot.ts"
import { Input } from "../schema/Input.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"

export class InputResolver extends Context.Service<
  InputResolver,
  {
    /** The workspace-relative paths of the files to check. */
    readonly paths: Effect.Effect<ReadonlyArray<WorkspacePath>, InputResolutionError>
    /** One of those files, with what it holds. */
    readonly read: (path: WorkspacePath) => Effect.Effect<Input, InputResolutionError>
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

/** Resolves the files the configuration selects, with what each holds on disk. */
export const layerFromFs = Layer.effect(
  InputResolver,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const { files } = yield* WorkspaceFiles.WorkspaceFiles
    return {
      paths: Effect.succeed(files),
      read: Effect.fn("InputResolver.read")(
        function* (file) {
          const content = yield* fs.readFileString(path.join(root, file))
          return yield* pipe({ path: file, content }, S.decodeEffect(Input))
        },
        (effect, file) => Effect.mapError(effect, (cause) => InputResolutionError.make({ path: file, cause }))
      )
    }
  })
).pipe(Layer.provide(WorkspaceFiles.layer))
