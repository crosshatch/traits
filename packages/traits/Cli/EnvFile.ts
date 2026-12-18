import { Array, ConfigProvider, Effect, FileSystem, Layer, Option, Path, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { GitRoot } from "../Git/GitRoot.ts"

export class EnvFileNotFoundError extends S.TaggedError<EnvFileNotFoundError>()("EnvFileNotFoundError", {
  dotenv: S.String.annotateKey({ description: "The file as it was named." }),
  searched: S.Array(S.String).annotateKey({ description: "The paths it was looked for at, in order." })
}) {
  override get message() {
    return `No file named ${this.dotenv} was found at ${Array.join(this.searched, ", ")}.`
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}

export const layer = (options: { readonly dotenv?: string | undefined }) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root, main } = yield* GitRoot
    const dotenv = options.dotenv ?? ".env"
    const candidates = path.isAbsolute(dotenv)
      ? [dotenv]
      : Array.dedupe([
          path.resolve(dotenv),
          path.join(root, dotenv),
          ...(main === undefined ? [] : [path.join(main, dotenv)])
        ])
    const resolved = yield* Effect.findFirst(candidates, (candidate) =>
      fs.exists(candidate).pipe(Effect.orElseSucceed(() => false))
    ).pipe(Effect.map(Option.getOrUndefined))
    if (resolved === undefined) {
      return options.dotenv === undefined
        ? Layer.empty
        : yield* EnvFileNotFoundError.make({ dotenv, searched: candidates })
    }
    return ConfigProvider.layerAdd(ConfigProvider.fromDotEnv({ path: resolved }))
  }).pipe(Layer.unwrap)
