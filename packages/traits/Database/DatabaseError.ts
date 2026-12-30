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

/** How drizzle-kit would bring a store to the current schema, or why it could not derive the statements. */
export type DatabaseSchemaPlan = typeof DatabaseSchemaPlan.Type
export const DatabaseSchemaPlan = S.TaggedUnion({
  Statements: { statements: S.NonEmptyArray(S.String) },
  Underivable: { cause: S.Unknown }
})

/** Why opening, initializing or querying the store failed. */
export type DatabaseErrorReason = typeof DatabaseErrorReason.Type
export const DatabaseErrorReason = S.TaggedUnion({
  /** An existing store does not hold the current schema. */
  SchemaDrift: { path: S.String, expected: S.Array(S.String), actual: S.Array(S.String), plan: DatabaseSchemaPlan },
  LiveSnapshot: {},
  NotRegularFile: { path: S.String },
  FileSystem: { cause: S.Union([S.instanceOf(PlatformError.PlatformError), S.instanceOf(PlatformError.BadArgument)]) },
  SchemaInitialization: { cause: S.Unknown },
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
        SchemaDrift: ({ path, expected, actual, plan }) =>
          Array.join(
            [
              `${path} does not hold the current schema. Migrate it in place and keep every row of models, assessments and segments, which hold past checks. Never delete or recreate the file. Stop other Traits processes and save a backup outside the repository first, then run PRAGMA foreign_keys = OFF before opening a transaction, since it has no effect inside one and rebuilding a table with foreign keys on deletes the rows that refer to it. Make the changes in one transaction, and before committing check PRAGMA integrity_check and PRAGMA foreign_key_check and confirm that the row counts of models, assessments and segments are unchanged.`,
              DatabaseSchemaPlan.match(plan, {
                Statements: (plan) =>
                  `These statements would bring it to the current schema. Review them before running any: a dropped column and an added one may be a rename, and a NOT NULL column without a default needs a value for the existing rows.\n\n${Array.join(plan.statements, "\n")}`,
                Underivable: () =>
                  "No statements could be derived, which happens when a column or table may have been renamed. Compare the two schemas to work out the changes."
              }),
              `Current schema:\n\n${Array.join(expected, "\n")}`,
              `Schema of ${path}:\n\n${Array.join(actual, "\n")}`
            ],
            "\n\n"
          ),
        LiveSnapshot: () => "Choose a snapshot directory different from the live database directory.",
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
