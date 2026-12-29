import { Effect, FileSystem, pipe, Schema as S } from "effect"

import * as ProjectLock from "../ProjectLock/index.ts"
import type { Digest, WorkspacePath } from "../schema/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as JsonString from "../util/JsonString.ts"
import * as FormatConfig from "./FormatConfig.ts"
import { InheritanceConfig } from "./InheritanceConfig.ts"
import * as TraitsConfig from "./TraitsConfig.ts"

/**
 * Runs an effect with the rulings given in place of the ones the configuration was loaded with. An operation that
 * saves rulings and carries on wraps what follows in this, since the configuration it was given is as the file stood
 * when it began.
 */
export const withInheritance = (inheritance: InheritanceConfig) =>
  Effect.updateService(TraitsConfig.CurrentTraitsConfig, (config) => ({ ...config, inheritance }))

/** Runs an effect as if the trait file were enabled on the definition with the digest, without recording that it is. */
export const withEnabled = (ruling: { readonly path: WorkspacePath; readonly digest: Digest.Digest }) =>
  Effect.updateService(TraitsConfig.CurrentTraitsConfig, (config) => ({
    ...config,
    inheritance: {
      ...config.inheritance,
      enabled: { ...config.inheritance.enabled, [ruling.path]: ruling.digest }
    }
  }))

/**
 * Replaces the rulings on traits from outside the project in the configuration file, and gives them as they stood
 * before and as they stand after. The file is locked from read to write, so updates made at once are all kept, and it
 * is written with two-space indentation, its other keys in the order they had and inheritance last, its rulings
 * grouped by directory and sorted. When the configuration names a formatter, its output is written instead, once it is
 * confirmed to still be a JSON object. The configuration of the operation under way is not changed:
 * see withInheritance.
 */
export const updateInheritance = Effect.fn("TraitsConfig.updateInheritance")(function* (
  update: (current: InheritanceConfig) => InheritanceConfig
) {
  const fs = yield* FileSystem.FileSystem
  const target = yield* TraitsConfig.path
  const { format } = yield* TraitsConfig.CurrentTraitsConfig
  return yield* Effect.gen(function* () {
    const text = yield* fs.readFileString(target)
    const document = yield* pipe(text, JsonString.decode(S.JsonObject))
    const previous = yield* pipe(document.inheritance ?? {}, S.decodeUnknownEffect(InheritanceConfig))
    const current = update(previous)
    const { inheritance: _, ...rest } = document
    const inheritance = yield* pipe(current, S.encodeEffect(InheritanceConfig))
    const updated = yield* pipe({ ...rest, inheritance }, S.encodeEffect(S.fromJsonString(S.JsonObject, { space: 2 })))
    const formatted =
      format === undefined
        ? `${updated}\n`
        : yield* FormatConfig.format({ config: format, path: TraitsConfig.filename, text: `${updated}\n` }).pipe(
            Effect.tap(JsonString.decode(S.JsonObject))
          )
    yield* AtomicFile.write(formatted, target)
    return { previous, current }
  }).pipe(ProjectLock.withLock(target))
})
