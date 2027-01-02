import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"

import type { Input } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as TempRepo from "./TempRepo.ts"

/** The file that defines the trait. */
const file = ({ body, ...frontmatter }: Trait.Trait) =>
  pipe(
    { frontmatter, body },
    Frontmatter.serialize(Trait.TraitFrontmatter),
    Effect.map((content) => ({ path: `traits/${frontmatter.name}.trait`, content }))
  )

export const resolve = (trait: Trait.Trait) => file(trait).pipe(Effect.flatMap(Trait.resolve))

/** Writes the inputs and the files of the traits into the repository at `root`. */
export const write = Effect.fnUntraced(function* ({
  root,
  traits,
  inputs
}: {
  readonly root: string
  readonly traits: ReadonlyArray<Trait.Trait>
  readonly inputs: ReadonlyArray<Input>
}) {
  const files = yield* Effect.forEach(traits, file, { concurrency: "unbounded" })
  yield* Effect.forEach([...files, ...inputs], ({ path, content }) => TempRepo.write({ root, file: path, content }), {
    concurrency: "unbounded",
    discard: true
  })
})
