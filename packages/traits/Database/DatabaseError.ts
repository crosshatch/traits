import { EffectDrizzleQueryError } from "drizzle-orm/effect-core"
import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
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
  /** A version is unknown or its schema differs from the one that shipped. */
  SchemaDrift: {
    path: S.String,
    version: S.Int,
    latest: S.Int,
    expected: S.Array(S.String),
    actual: S.Array(S.String)
  },
  LiveSnapshot: {},
  MissingModelRow: { cause: S.instanceOf(Cause.NoSuchElementError) },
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
        SchemaDrift: ({ path, version, latest, expected, actual }) => {
          if (version > latest) {
            return `${path} is at database version ${version}. This release supports up to ${latest}. Leave the file in place and update Traits.`
          }
          if (version <= 0) {
            return `${path} has tables but no Traits database version, so Traits cannot tell which migrations it has had. Leave it in place and follow "Check the local databases" in SETUP.md to repair it. Do not set user_version only to clear this error.`
          }
          return Array.join(
            [
              `${path} differs from the schema for database version ${version}. Follow "Check the local databases" in SETUP.md to repair it: stop Traits, save a backup outside the repository, then change the tables to match the expected schema. Leave user_version as it is.`,
              `Expected schema for version ${version}:\n\n${Array.join(expected, "\n")}`,
              `Schema of ${path}:\n\n${Array.join(actual, "\n")}`
            ],
            "\n\n"
          )
        },
        Migration: ({ name, cause }) =>
          `Migration ${name} failed: ${CauseUtil.rootMessage(cause)}\n\nThe database was left as it was. Follow "Check the local databases" in SETUP.md to apply the migration by hand.`,
        LiveSnapshot: () => "Choose a snapshot directory different from the live database directory.",
        MissingModelRow: () => "The model upsert returned no row.",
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
