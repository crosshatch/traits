import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as ChildProcess from "effect/process/ChildProcess"
import * as String from "effect/String"

import { GitRoot } from "../Git/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import { copyAssessments } from "./copyAssessments.ts"

const uploads =
  '.artifacts[] | select(.expired | not) | select(.workflow_run.repository_id != null and .workflow_run.repository_id == .workflow_run.head_repository_id) | "\\(.created_at) \\(.workflow_run.id)"'

/** Merge the newest decisions that the GitHub Action saved for the repository into the current database and give how many assessments were added, or nothing when no run has saved any. The GitHub CLI finds the repository and supplies the sign-in. Runs of forks are never trusted. */
export const pullAssessments = Effect.fn("Local.pullAssessments")(function* (cacheKey: string) {
  const fs = yield* FileSystem.FileSystem
  const { root } = yield* GitRoot
  const name = `traits-decisions-${cacheKey}`
  const gh = (args: ReadonlyArray<string>) =>
    ChildProcess.make("gh", args, { cwd: root }).pipe(ProcessUtil.run, ProcessUtil.checked)
  const listing = yield* gh([
    "api",
    "--paginate",
    `repos/{owner}/{repo}/actions/artifacts?per_page=100&name=${encodeURIComponent(name)}`,
    "--jq",
    uploads
  ])
  const found = pipe(listing, String.split("\n"), Array.filter(String.isNonEmpty))
  if (!Array.isReadonlyArrayNonEmpty(found)) {
    return Option.none<number>()
  }
  const run = pipe(Array.max(found, Order.String), String.split(" "), Array.lastNonEmpty)
  const directory = yield* fs.makeTempDirectoryScoped()
  yield* gh(["run", "download", run, "--name", name, "--dir", directory])
  return yield* Effect.asSome(copyAssessments(directory))
}, Effect.scoped)
