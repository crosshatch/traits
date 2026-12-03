import type { Effect } from "effect"

import type { TraitName } from "../Trait/TraitName.ts"
import type { Page, PageParams } from "../util/Page.ts"
import type { NoSuchSourceVersionError, NoSuchTraitError } from "./TraitSourceError.ts"
import type { TraitWithMetadata } from "./TraitWithMetadata.ts"

export interface TraitSourceVersion {
  readonly list: (options?: PageParams) => Effect.Effect<Page<TraitWithMetadata>, NoSuchSourceVersionError>

  readonly get: (options: {
    readonly name: TraitName
  }) => Effect.Effect<TraitWithMetadata, NoSuchSourceVersionError | NoSuchTraitError>
}
