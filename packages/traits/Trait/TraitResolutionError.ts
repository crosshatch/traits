import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import * as CliError from "effect/cli/CliError"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"
import * as SchemaIssue from "effect/SchemaIssue"

export class TraitResolutionError extends S.TaggedError<TraitResolutionError, { readonly brand: unique symbol }>()(
  "TraitResolutionError",
  {
    path: S.String,
    cause: S.Defect()
  }
) {
  override get message() {
    return `The trait at ${this.path} could not be resolved.`
  }

  /** Whether the file has a frontmatter field that only releases before 0.7 read. */
  get outdated() {
    return (
      S.is(S.instanceOf(S.SchemaError))(this.cause) &&
      Array.some(pipe(this.cause.issue, SchemaIssue.makeFormatterStandardSchemaV1()).issues, (issue) =>
        Array.contains(["requirement", "applicability"], issue.path?.[0])
      )
    )
  }

  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}
