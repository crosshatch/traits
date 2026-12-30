import * as Array from "effect/Array"
import * as S from "effect/Schema"

import { ResolvedFile } from "../schema/index.ts"
import { Trait } from "./Trait.ts"

export const TraitFiles = Trait.pipe(ResolvedFile.ResolvedFile, S.Array).check(
  S.makeFilter(
    (traits) =>
      new Set(Array.map(traits, (trait) => trait.pin.path)).size === traits.length ||
      "Each trait file must have a unique path.",
    {
      identifier: "UniqueTraitPaths",
      title: "Unique trait paths",
      description: "No two resolved trait files share a path."
    }
  )
)
