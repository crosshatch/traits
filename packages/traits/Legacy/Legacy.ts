import { Array, Effect, FileSystem, Option, Path, Predicate, Schema as S, String } from "effect"

import * as GitFiles from "../Git/GitFiles.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { isTraitFilePath } from "../schema/TraitFilePath.ts"
import * as Frontmatter from "../util/Frontmatter.ts"

/** The name of the module at the workspace root that configured earlier releases. */
export const configFilename = "traits.ts"

const isEarlier = Predicate.or(Predicate.hasProperty("requirement"), Predicate.hasProperty("applicability"))

const parse = Frontmatter.parse(S.Record(S.String, S.Unknown))

/** The path of the module that configured an earlier release, when the workspace still has it. */
export const config = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = path.join(root, configFilename)
  const configures = yield* fs.readFileString(file).pipe(
    Effect.map(String.includes("layerDecisionModel")),
    Effect.orElseSucceed(() => false)
  )
  return configures ? Option.some(file) : Option.none()
}).pipe(Effect.withSpan("Legacy.config"))

/** The workspace-relative paths of the trait files whose frontmatter only an earlier release read. */
export const traits = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const files = yield* GitFiles.list({ gitignore: true }).pipe(
    Effect.map(Array.filter(isTraitFilePath)),
    Effect.orElseSucceed(() => Array.empty<string>())
  )
  return yield* Effect.filter(
    files,
    (file) =>
      fs.readFileString(path.join(root, file)).pipe(
        Effect.flatMap((text) => parse({ text, path: file })),
        Effect.map(({ frontmatter }) => isEarlier(frontmatter)),
        Effect.orElseSucceed(() => false)
      ),
    { concurrency: 16 }
  ).pipe(Effect.map(Array.sort(String.Order)))
}).pipe(Effect.withSpan("Legacy.traits"))
