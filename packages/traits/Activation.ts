import { eq } from "drizzle-orm"
import * as Effect from "effect/Effect"

import * as Database from "./Database/index.ts"
import { T } from "./Tables/index.ts"

/** Whether Traits is turned off for the agents of this repository. On until disabled. The setting is in the provided database, which the worktrees of a repository share. */
export const disabled = Database.Database.use((db) =>
  db
    .select({ disabled: T.settings.disabled })
    .from(T.settings)
    .where(eq(T.settings.id, 1))
    .pipe(
      Effect.map(([saved]) => saved?.disabled ?? false),
      Database.attempt
    )
)

export const save = (disabled: boolean) =>
  Database.Database.use((db) =>
    db
      .insert(T.settings)
      .values({ id: 1, disabled })
      .onConflictDoUpdate({ target: T.settings.id, set: { disabled } })
      .pipe(Effect.asVoid, Database.attempt)
  )
