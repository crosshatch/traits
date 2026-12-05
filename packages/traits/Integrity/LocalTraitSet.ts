import { Array, Effect, FileSystem, Layer, Option, Path, String } from "effect"

import { Repository } from "../Repository.ts"
import type { TraitName } from "../Trait/TraitName.ts"
import { readRetiredTrait, readTrait, type TraitFile } from "./readTrait.ts"
import * as TraitPath from "./TraitPath.ts"
import { type Located, TraitSet } from "./TraitSet.ts"

/** The traits kept in a directory of the repository's working tree, and the retired ones kept in its retired directory. */
export const layer = (directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* Repository

    const all = Effect.fnUntraced(function* <A extends { readonly name: TraitName }>(
      within: string,
      parse: (input: TraitFile) => Effect.Effect<A, { readonly message: string }>
    ) {
      const exists = yield* fs.exists(path.join(root, within))
      const entries = exists ? yield* fs.readDirectory(path.join(root, within)) : []
      const files = Array.sort(Array.filter(entries, String.endsWith(".md")), String.Order)
      return yield* Effect.forEach(
        files,
        Effect.fnUntraced(function* (file) {
          const where = `${within}/${file}`
          const text = yield* fs.readFileString(path.join(root, where))
          const parsed = yield* Effect.result(parse({ text, path: where }))
          if (parsed._tag === "Failure") {
            return { located: Option.none<Located<A>>(), problems: [`${where}: ${parsed.failure.message}`] }
          }
          const trait = parsed.success
          return {
            located: Option.some<Located<A>>({ path: where, trait }),
            problems:
              `${trait.name}.md` === file
                ? []
                : [`${where}: the trait is named ${trait.name}, so its file must be ${trait.name}.md.`]
          }
        }),
        { concurrency: 16 }
      )
    })

    const active = yield* all(directory, readTrait)
    const retired = yield* all(TraitPath.retiredWithin(directory), readRetiredTrait)
    return {
      active: Array.getSomes(Array.map(active, ({ located }) => located)),
      retired: Array.getSomes(Array.map(retired, ({ located }) => located)),
      problems: Array.flatMap([...active, ...retired], ({ problems }) => problems)
    }
  }).pipe(Layer.effect(TraitSet))
