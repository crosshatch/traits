import { eq } from "drizzle-orm"
import * as Effect from "effect/Effect"

import * as Database from "./Database/index.ts"
import { T } from "./Tables/index.ts"

export interface Settings {
  readonly journal: boolean
  readonly disabled: boolean
}

const id = 1

const defaults: Settings = { journal: false, disabled: false }

/** The settings of this repository, each at its default until saved. They are in the provided database, which the worktrees of a repository share. */
export const read = Database.Database.use((db) =>
  db
    .select({ journal: T.settings.journal, disabled: T.settings.disabled })
    .from(T.settings)
    .where(eq(T.settings.id, id))
    .pipe(
      Effect.map(([saved]): Settings => saved ?? defaults),
      Database.attempt
    )
)

/** Saves the settings given and keeps the rest. */
export const update = (settings: Partial<Settings>) =>
  Database.Database.use((db) =>
    db
      .insert(T.settings)
      .values({ id, ...settings })
      .onConflictDoUpdate({ target: T.settings.id, set: settings })
      .pipe(Effect.asVoid, Database.attempt)
  )
