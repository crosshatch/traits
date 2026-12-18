import { Cause, Context, Effect, FileSystem, Layer, Path, Schema as S } from "effect"
import { CliError } from "effect/cli"
import { Digest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"
import * as ResolvedTrait from "./ResolvedTrait.ts"
import * as Trait from "./Trait.ts"

export class TraitResolver extends Context.Service<
  TraitResolver,
  {
    readonly traits: Effect.Effect<ReadonlyArray<ResolvedTrait.ResolvedTrait>, TraitResolutionError>
  }
>()("traits/Trait/TraitResolver") {}

export class TraitResolutionError extends S.TaggedError<TraitResolutionError>()("TraitResolutionError", {
  path: S.String,
  cause: S.Defect()
}) {
  override get message() {
    return `The trait at ${this.path} could not be resolved.`
  }
  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}

const parse = Frontmatter.parse(Trait.TraitFrontmatter)

/** Resolves the traits written as Markdown files among the files the configuration selects, and those its whitelist adds: the files directly inside a directory whose name ends in traits, and those named *.trait.md anywhere. */
export const layerFromFs = Layer.effect(
  TraitResolver,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const digest = yield* Digest.Digest
    const { root } = yield* GitRoot
    const { traitFiles } = yield* WorkspaceFiles.WorkspaceFiles
    return {
      traits: Effect.forEach(
        traitFiles,
        Effect.fn("TraitResolver.read")(
          function* (file) {
            const text = yield* fs.readFileString(path.join(root, file))
            const { frontmatter, body } = yield* parse({ text, path: file })
            return yield* ResolvedTrait.make(body === "" ? frontmatter : { ...frontmatter, body })
          },
          (effect, file) =>
            effect.pipe(
              Effect.provideService(Digest.Digest, digest),
              Effect.mapError((cause) => TraitResolutionError.make({ path: file, cause }))
            )
        ),
        { concurrency: 16 }
      )
    }
  })
).pipe(Layer.provide(WorkspaceFiles.layer))
