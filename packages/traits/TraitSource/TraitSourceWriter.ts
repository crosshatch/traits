import type { Effect, Array } from "effect"

import type { TraitSourceChangeset } from "./TraitSourceChangeset.ts"

export interface TraitSourceWriter {
  readonly push: (changesets: Array.NonEmptyReadonlyArray<TraitSourceChangeset>) => Effect.Effect<void>
}
