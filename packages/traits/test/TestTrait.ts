import { Effect, pipe } from "effect"

import * as Trait from "../Trait/index.ts"
import * as Frontmatter from "../util/Frontmatter.ts"

export const resolve = Effect.fnUntraced(function* ({ body, ...frontmatter }: Trait.Trait) {
  const content = yield* pipe({ frontmatter, body }, Frontmatter.serialize(Trait.TraitFrontmatter))
  return yield* Trait.resolve({ path: `traits/${frontmatter.name}.md`, content })
})
