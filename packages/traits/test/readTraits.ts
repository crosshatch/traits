import Path from "node:path"

import { Array, Effect, FileSystem, Order, String } from "effect"

import { TraitFrontmatter } from "../Trait/Trait.ts"
import * as Frontmatter from "../util/Frontmatter.ts"

/** The directory this repository keeps its own traits in. */
export const directory = Path.join(import.meta.dirname, "../../../traits")

const parse = Frontmatter.parse(TraitFrontmatter)

/** The names of the trait files in the repository's own traits, in order. */
export const traitFiles = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const entries = yield* fs.readDirectory(directory)
  return Array.sort(Array.filter(entries, String.endsWith(".md")), Order.String)
})

/** Reads one of the repository's own traits, decoded as the schema says. */
export const readTrait = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(Path.join(directory, file))
  return yield* parse({ text, path: file })
})

/** The repository's own traits, in the order of their files. */
export const readTraits = traitFiles.pipe(
  Effect.flatMap(
    Effect.forEach((file) => readTrait(file).pipe(Effect.map(({ frontmatter }) => frontmatter)), { concurrency: 1 })
  )
)
