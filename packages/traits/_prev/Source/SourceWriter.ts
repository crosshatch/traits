import type { Effect } from "effect"

import type { SourceUnavailableError, TraitNotFoundError } from "./Source.ts"
import type { SourceChange } from "./SourceChange.ts"

export interface SourceWriter {
  readonly write: (change: SourceChange) => Effect.Effect<void, TraitNotFoundError | SourceUnavailableError>
}
