import { Array, Effect, Layer, Option, Result, String } from "effect"
import { ChildProcess } from "effect/process"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

const ignored = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const files = [Database.filename, `${Database.filename}-journal`]
  const { stdout } = yield* ProcessUtil.run(ChildProcess.make("git", ["-C", root, "check-ignore", ...files]))
  const found = new Set(String.split(stdout, "\n"))
  return Array.every(files, (file) => found.has(file))
}).pipe(Effect.orElseSucceed(() => true))

/** Whether the local database opens, and whether Git ignores its files. */
export const database = Effect.gen(function* () {
  const supplied = yield* Effect.serviceOption(Database.Database)
  if (Option.isSome(supplied)) return { issues: [], warnings: [] }
  const opened = yield* Layer.build(Database.layer).pipe(Effect.scoped, Effect.result)
  const hidden = yield* ignored
  return {
    issues: Result.isFailure(opened) ? [PreflightIssue.cases.DatabaseUnusable.make({ cause: opened.failure })] : [],
    warnings: hidden ? [] : [PreflightIssue.cases.DatabaseNotIgnored.make({})]
  }
})
