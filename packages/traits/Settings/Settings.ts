import * as Effect from "effect/Effect"

import * as Database from "../Database/index.ts"
import readSettings from "./readSettings.sql"
import updateSettings from "./updateSettings.sql"

export interface Settings {
  readonly disabled: boolean
}

const defaults: Settings = { disabled: false }

/** The settings of this repository, each at its default until saved. They are in the provided database, which the worktrees of a repository share. */
export const read = Database.run(readSettings).pipe(Effect.map((saved): Settings => saved ?? defaults))

/** Saves the settings given and keeps the rest. */
export const update = ({ disabled }: Partial<Settings>) =>
  Database.run(updateSettings, { disabled: disabled === undefined ? null : Number(disabled) })
