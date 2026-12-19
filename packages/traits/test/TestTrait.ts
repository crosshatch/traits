import { Effect } from "effect"

import * as Trait from "../Trait/index.ts"
import * as ResolvedTrait from "../Trait/ResolvedTrait.ts"
import * as Frontmatter from "../util/Frontmatter.ts"

export const resolve = Effect.fnUntraced(function* ({ body, ...frontmatter }: Trait.Trait) {
  const content = yield* Frontmatter.serialize(Trait.TraitFrontmatter)({ frontmatter, body })
  return yield* ResolvedTrait.make({ path: `traits/${frontmatter.name}.md`, content })
})
