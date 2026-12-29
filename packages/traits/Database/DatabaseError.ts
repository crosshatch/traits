import { EffectDrizzleQueryError } from "drizzle-orm/effect-core"
import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import * as Match from "effect/Match"
import * as PlatformError from "effect/PlatformError"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"
import type * as SchemaIssue from "effect/SchemaIssue"
import * as SqlError from "effect/sql/SqlError"

import * as CauseUtil from "../util/CauseUtil.ts"

/** Why opening, initializing or querying the store failed. */
export type DatabaseErrorReason = typeof DatabaseErrorReason.Type
export const DatabaseErrorReason = S.TaggedUnion({
  /** An existing store holds a schema that no migration leaves behind. */
  SchemaDrift: { path: S.String, expected: S.Array(S.String), actual: S.Array(S.String) },
  NotRegularFile: { path: S.String },
  FileSystem: { cause: S.Union([S.instanceOf(PlatformError.PlatformError), S.instanceOf(PlatformError.BadArgument)]) },
  Migration: { name: S.String, cause: S.Unknown },
  InvalidData: { cause: S.instanceOf(S.SchemaError) },
  Query: { cause: S.Union([SqlError.SqlError, EffectDrizzleQueryError]) }
})

export class DatabaseError extends S.TaggedError<DatabaseError, { readonly brand: unique symbol }>()("DatabaseError", {
  reason: DatabaseErrorReason
}) {
  override readonly [Runtime.errorExitCode] = 3

  override get message() {
    const detail = Match.value(this.reason).pipe(
      Match.tags({
        SchemaDrift: ({ path, expected, actual }) =>
          Array.join(
            [
              `${path} holds a schema that this release does not know. If a later release of Traits wrote it, update Traits and leave the file as it is. Otherwise a preview build wrote it or it was changed by hand: migrate it in place to the current schema below and keep every row of models, assessments and segments, which hold past checks. Never delete or recreate the file. Stop other Traits processes and save a backup outside the repository first, then run PRAGMA foreign_keys = OFF before opening a transaction, since it has no effect inside one and rebuilding a table with foreign keys on deletes the rows that refer to it. Make the changes in one transaction, and before committing check PRAGMA integrity_check and PRAGMA foreign_key_check and confirm that the row counts of models, assessments and segments are unchanged. A column missing from one schema and one missing from the other may be a rename, so ask the user when the names do not settle it.`,
              `Current schema:\n\n${Array.join(expected, "\n")}`,
              `Schema of ${path}:\n\n${Array.join(actual, "\n")}`
            ],
            "\n\n"
          ),
        NotRegularFile: () => "Expected a regular traits.sqlite file."
      }),
      Match.orElse((reason) => CauseUtil.rootMessage(reason.cause))
    )
    return `Cannot access the Traits database: ${detail}`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}

/** Saved rows that no longer decode. */
export const invalidData = (cause: S.SchemaError | SchemaIssue.Issue) =>
  DatabaseError.make({
    reason: DatabaseErrorReason.cases.InvalidData.make({
      cause: S.isSchemaError(cause) ? cause : new S.SchemaError(cause)
    })
  })
