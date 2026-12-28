import { Array, ConfigProvider, Effect, FileSystem, Layer, Path, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { GitRoot } from "../Git/index.ts"

export class EnvFileNotFoundError extends S.TaggedError<EnvFileNotFoundError, { readonly brand: unique symbol }>()(
  "EnvFileNotFoundError",
  {
    dotenv: S.String.annotateKey({ description: "The file as it was named." }),
    searched: S.Array(S.String).annotateKey({ description: "The paths it was looked for at, in order." })
  }
) {
  override get message() {
    return `No file named ${this.dotenv} was found at ${Array.join(this.searched, ", ")}.`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}

export const layer = (dotenv?: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root, main } = yield* GitRoot
    const file = dotenv ?? ".env"
    const candidates = Array.dedupe([path.resolve(file), path.resolve(root, file), path.resolve(main ?? root, file)])

    for (const candidate of candidates) {
      if (yield* fs.exists(candidate)) {
        return ConfigProvider.layerAdd(ConfigProvider.fromDotEnv({ path: candidate }))
      }
    }

    if (dotenv === undefined) {
      return Layer.empty
    }
    return yield* EnvFileNotFoundError.make({ dotenv, searched: candidates })
  }).pipe(Layer.unwrap)
