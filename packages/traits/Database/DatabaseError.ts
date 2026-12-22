import { EffectDrizzleQueryError } from "drizzle-orm/effect-core"
import { Array, Match, PlatformError, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"
import { SqlError } from "effect/sql/SqlError"

import * as CauseUtil from "../util/CauseUtil.ts"

export type DatabaseErrorReason = typeof DatabaseErrorReason.Type
export const DatabaseErrorReason = S.TaggedUnion({
  MissingColumns: { path: S.String, columns: S.NonEmptyArray(S.String) },
  NotRegularFile: { path: S.String },
  FileSystem: { cause: S.Union([S.instanceOf(PlatformError.PlatformError), S.instanceOf(PlatformError.BadArgument)]) },
  SchemaInitialization: { cause: S.Unknown },
  InvalidData: { cause: S.instanceOf(S.SchemaError) },
  Query: { cause: S.Union([SqlError, EffectDrizzleQueryError]) }
})

export class DatabaseError extends S.TaggedError<DatabaseError>()("DatabaseError", {
  reason: DatabaseErrorReason
}) {
  override readonly [Runtime.errorExitCode] = 3

  override get message() {
    const detail = Match.value(this.reason).pipe(
      Match.tag("MissingColumns", ({ path, columns }) => `${path} lacks ${Array.join(columns, ", ")}`),
      Match.tag("NotRegularFile", () => "Expected a regular traits.sqlite file."),
      Match.orElse(({ cause }) => CauseUtil.rootMessage(cause))
    )
    return `Cannot access the Traits database: ${detail}`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
