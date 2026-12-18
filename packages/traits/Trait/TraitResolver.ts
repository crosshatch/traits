import { Cause, Context, Effect, FileSystem, Layer, Path, PathFilter, Schema as S, Stream } from "effect"
import { CliError } from "effect/cli"
import { Digest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import { type ResolvedTrait, resolve } from "./ResolvedTrait.ts"
import * as Trait from "./Trait.ts"

export class TraitResolver extends Context.Service<
  TraitResolver,
  {
    readonly traits: Stream.Stream<ResolvedTrait, TraitResolutionError>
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

/** The files that hold traits: those directly inside a directory whose name ends in traits, and those named *.trait.md anywhere. */
export const files = PathFilter.select(["**/*traits/*.md", "**/*.trait.md", "!**/.git", "!**/node_modules"], {
  dot: true
})

const parse = Frontmatter.parse(Trait.TraitFrontmatter)

/** Resolves the traits written as Markdown files in the repository: those directly inside a directory whose name ends in traits, and those named *.trait.md anywhere. */
export const layerFromFs = Layer.effect(
  TraitResolver,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const digest = yield* Digest.Digest
    const { root } = yield* GitRoot
    return {
      traits: Stream.fromIterableEffect(
        fs.glob(files, { root }).pipe(Effect.mapError((cause) => TraitResolutionError.make({ path: root, cause })))
      ).pipe(
        Stream.mapEffect(
          Effect.fn("TraitResolver.read")(
            function* (file) {
              const text = yield* fs.readFileString(path.join(root, file))
              const { frontmatter, body } = yield* parse({ text, path: file })
              return yield* resolve(body === "" ? frontmatter : { ...frontmatter, body })
            },
            (effect, file) =>
              effect.pipe(
                Effect.provideService(Digest.Digest, digest),
                Effect.mapError((cause) => TraitResolutionError.make({ path: file, cause }))
              )
          )
        )
      )
    }
  })
)
