import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Result from "effect/Result"
import * as String from "effect/String"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

const ignored = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const files = [Database.filename, `${Database.filename}-journal`]
  const { stdout } = yield* ProcessUtil.run(ChildProcess.make("git", ["-C", root, "check-ignore", ...files]))
  const found = new Set(String.split(stdout, "\n"))
  return Array.every(files, (file) => found.has(file))
}).pipe(Effect.orElseSucceed(() => true))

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
