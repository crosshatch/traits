import { Array, Cause, Context, Effect, FileSystem, Layer, Path, PathFilter, pipe, Schema as S } from "effect"
import { CliError } from "effect/cli"
import { Digest as CryptoDigest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import { Digest } from "../schema/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as ContextUtil from "../util/ContextUtil.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"
import { Trait, TraitCriteria, TraitFrontmatter } from "./Trait.ts"
import * as TraitLocation from "./TraitLocation.ts"

const parse = Frontmatter.parse(TraitFrontmatter)

/** A trait is pinned by its criteria, which are all the decision model judges by. Other edits leave its pin unchanged. */
export const resolve = Effect.fn("Trait.resolve")(function* (input: Input.Input) {
  const { frontmatter, body } = yield* parse(input)
  const content = yield* Trait.makeEffect(body === "" ? frontmatter : { ...frontmatter, body })
  const criteria = yield* TraitCriteria.makeEffect(content)
  const digest = yield* pipe(criteria, Digest.fromJson(TraitCriteria))
  const pin = yield* pipe({ path: input.path, digest }, S.decodeEffect(Input.FilePin))
  return { pin, content } satisfies Input.ResolvedFile<Trait>
})

export const TraitFiles = Trait.pipe(Input.ResolvedFile, S.Array).check(
  S.makeFilter(
    (traits) =>
      new Set(Array.map(traits, ({ pin }) => pin.path)).size === traits.length ||
      "Each trait file must have a unique path."
  )
)

export class TraitResolver extends Context.Service<
  TraitResolver,
  {
    /** Every trait definition of the project. Fails on the first one that cannot be resolved. */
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

/** Reads and parses one trait file, named by its workspace-relative path. */
export const read = Effect.fn("TraitResolver.read")(
  function* (file: string) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const text = yield* fs.readFileString(path.join(root, file))
    return yield* resolve({ path: file, content: text })
  },
  (effect, file) => Effect.mapError(effect, (cause) => TraitResolutionError.make({ path: file, cause }))
)

const discovered = Effect.gen(function* () {
  const workspace = yield* WorkspaceFiles.WorkspaceFiles
  const { whitelist } = yield* CurrentTraitsConfig
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const whitelisted = yield* Array.isReadonlyArrayNonEmpty(whitelist)
    ? fs.glob(
        PathFilter.select(
          Array.flatMap(whitelist, (pattern) => [pattern, `${pattern}/**`]),
          { dot: true }
        ),
        { root }
      )
    : Effect.succeed(Array.empty<string>())
  return yield* workspace.select({ filter: TraitLocation.isFile, extra: whitelisted })
})

/** The sorted paths of the trait files: those Git lists and those whitelist adds, apart from the excluded ones. */
export const discover = discovered.pipe(Effect.provideServiceEffect(WorkspaceFiles.WorkspaceFiles, WorkspaceFiles.make))

/** Resolves the traits written as Markdown files discovered in the repository or added by whitelist: Markdown under the top-level traits/ tree, directly inside *traits directories, or named *.trait.md anywhere. */
export const layerFromFs = Layer.effect(
  TraitResolver,
  Effect.gen(function* () {
    const services = yield* ContextUtil.pick(FileSystem.FileSystem, Path.Path, CryptoDigest.Digest, GitRoot)
    const traitFiles = yield* discovered
    return {
      traits: Effect.forEach(traitFiles, read, { concurrency: 16 }).pipe(Effect.provide(services))
    }
  })
).pipe(Layer.provide(WorkspaceFiles.layer))
