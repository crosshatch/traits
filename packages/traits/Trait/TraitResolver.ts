import { Array, Cause, Effect, FileSystem, Path, PathFilter, pipe, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { GitRoot } from "../Git/index.ts"
import * as Input from "../Input/index.ts"
import { Digest } from "../schema/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"
import { Trait, TraitCriteria, TraitFrontmatter } from "./Trait.ts"
import * as TraitLocation from "./TraitLocation.ts"

const parse = Frontmatter.parse(TraitFrontmatter)

/** A trait is pinned by its criteria, which are all the decision model judges by. Other edits leave its pin unchanged. */
export const pin = Effect.fn("Trait.pin")(function* ({
  path,
  content
}: {
  readonly path: string
  readonly content: Trait
}) {
  const criteria = yield* pipe(content, S.decodeEffect(TraitCriteria))
  const digest = yield* pipe(criteria, Digest.fromJson(TraitCriteria))
  const pin = yield* pipe({ path, digest }, S.decodeEffect(Input.FilePin))
  return { pin, content } satisfies Input.ResolvedFile<Trait>
})

export const resolve = Effect.fn("Trait.resolve")(function* (input: Input.Input) {
  const { frontmatter, body } = yield* parse(input)
  const content = yield* Trait.makeEffect(body === "" ? frontmatter : { ...frontmatter, body })
  return yield* pin({ path: input.path, content })
})

export const TraitFiles = Trait.pipe(Input.ResolvedFile, S.Array).check(
  S.makeFilter(
    (traits) =>
      new Set(Array.map(traits, ({ pin }) => pin.path)).size === traits.length ||
      "Each trait file must have a unique path.",
    {
      identifier: "UniqueTraitPaths",
      title: "Unique trait paths",
      description: "No two resolved trait files share a path."
    }
  )
)

export class TraitResolutionError extends S.TaggedError<TraitResolutionError, { readonly brand: unique symbol }>()(
  "TraitResolutionError",
  {
    path: S.String,
    cause: S.Defect()
  }
) {
  override get message() {
    return `The trait at ${this.path} could not be resolved.`
  }

  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}

/** Reads and parses one trait file, named by its workspace-relative path. */
export const read = Effect.fn("Trait.read")(
  function* (file: string) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const text = yield* fs.readFileString(path.join(root, file))
    return yield* resolve({ path: file, content: text })
  },
  (effect, file) => Effect.mapError(effect, (cause) => TraitResolutionError.make({ path: file, cause }))
)

/** The sorted paths of the trait files: those Git lists and those whitelist adds, apart from the excluded ones. */
export const discover = Effect.gen(function* () {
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
  return yield* WorkspaceFiles.select({ filter: TraitLocation.isFile, extra: whitelisted })
}).pipe(Effect.withSpan("Trait.discover"))

/** Every trait definition of the project: Markdown directly inside *traits directories, or named *.trait.md anywhere, among the files Git lists or whitelist adds. Fails on the first one that cannot be resolved. */
export const traits = discover.pipe(Effect.flatMap(Effect.forEach(read, { concurrency: 16 })))
