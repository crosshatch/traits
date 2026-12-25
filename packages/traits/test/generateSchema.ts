import { generateDrizzleJson, generateMigration } from "drizzle-kit/payload/sqlite"
import { Effect } from "effect"

import { T } from "../Tables/index.ts"

export const generateSchema = Effect.gen(function* () {
  const empty = yield* Effect.promise(() => generateDrizzleJson({}))
  const current = yield* Effect.promise(() => generateDrizzleJson(T))
  return yield* Effect.promise(() => generateMigration(empty, current))
})
