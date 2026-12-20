import { Cause, Context, Effect, FileSystem, Layer, Path, Schema as S } from "effect"
import { CliError } from "effect/cli"
import { Digest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"
import { Trait, TraitFrontmatter, type TraitName } from "./Trait.ts"

const parse = Frontmatter.parse(TraitFrontmatter)

export const resolve = Input.resolve(
  Effect.fn("Trait.parse")(function* (input: Input.Input) {
    const { frontmatter, body } = yield* parse(input)
    return yield* Trait.makeEffect(body === "" ? frontmatter : { ...frontmatter, body })
  })
)

const duplicate = (traits: ReadonlyArray<Input.ResolvedFile<Trait>>) => {
  const paths = new Map<TraitName, string>()
  for (const {
    file,
    content: { name }
  } of traits) {
    const previous = paths.get(name)
    if (previous !== undefined)
      return { path: file.path, message: `Ambiguous trait name "${name}" in ${previous} and ${file.path}.` }
    paths.set(name, file.path)
  }
  return undefined
}

export const TraitFiles = Trait.pipe(Input.ResolvedFile, S.Array).check(
  S.makeFilter((traits) => duplicate(traits)?.message ?? true)
)

export class TraitResolver extends Context.Service<
  TraitResolver,
  {
    readonly traits: Effect.Effect<typeof TraitFiles.Type, TraitResolutionError>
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

/** Resolves the traits written as Markdown files discovered in the repository or added by whitelist: the files directly inside a directory whose name ends in traits, and those named *.trait.md anywhere. */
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
            return yield* resolve({ path: file, content: text })
          },
          (effect, file) =>
            effect.pipe(
              Effect.provideService(Digest.Digest, digest),
              Effect.mapError((cause) => TraitResolutionError.make({ path: file, cause }))
            )
        ),
        { concurrency: 16 }
      ).pipe(
        Effect.flatMap((traits) => {
          const conflict = duplicate(traits)
          return conflict === undefined
            ? Effect.succeed(traits)
            : Effect.fail(TraitResolutionError.make({ path: conflict.path, cause: conflict.message }))
        })
      )
    }
  })
).pipe(Layer.provide(WorkspaceFiles.layer))
