import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"

import * as Database from "../Database/index.ts"
import { GitIgnore } from "../Git/index.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

const files = [Database.filename, `${Database.filename}-journal`]

const ignored = GitIgnore.ignored(files).pipe(
  Effect.map((found) => found.length === files.length),
  Effect.orElseSucceed(() => true)
)

/** Whether the database opens, and whether Git ignores its files. */
export const database = Effect.all(
  { opened: Database.DatabaseProvider.use(Layer.build).pipe(Effect.result), hidden: ignored },
  { concurrency: "unbounded" }
).pipe(
  Effect.map(({ opened, hidden }) => ({
    opened,
    issues: Result.isFailure(opened) ? [PreflightIssue.cases.DatabaseUnusable.make({ cause: opened.failure })] : [],
    warnings: hidden ? [] : [PreflightIssue.cases.DatabaseNotIgnored.make({})]
  }))
)
