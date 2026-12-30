import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { GitFiles, GitRoot, GitSubmodule } from "../Git/index.ts"
import { GitCommitHash } from "../schema/index.ts"
import { filename, TraitsLock } from "../TraitsLock/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as UnpublishedSubmoduleError from "./UnpublishedSubmoduleError.ts"

/**
 * Fails when the staged lock file changes rulings on traits of a submodule whose current state a fresh clone would
 * not get: the submodule has uncommitted changes, the commit it has checked out is not the one staged for it, or that
 * commit is not on the default branch of its remote, which a branch merged by squashing and then deleted never is.
 * Where the remote's default branch is not known locally, any of its remote-tracking branches will do. Rulings are compared with those of the last commit, where a
 * lock file that is missing or does not decode counts as having none. Only local Git state is read, so a commit
 * counts as pushed as of the last fetch or push. Submodules that are not checked out are passed over.
 */
export const verify = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const path = yield* Path.Path
  const git = (directory: string, args: ReadonlyArray<string>) =>
    ChildProcess.make("git", ["-C", directory, ...args]).pipe(ProcessUtil.run)
  const output = (directory: string, args: ReadonlyArray<string>) =>
    git(directory, args).pipe(ProcessUtil.checked, Effect.map(String.trim))
  const rulings = Effect.fnUntraced(function* (revision: string) {
    const { exit, stdout } = yield* git(root, ["show", `${revision}:${filename}`])
    if (exit.exitCode !== 0) {
      return undefined
    }
    return yield* pipe(
      stdout,
      JsonString.decode(TraitsLock),
      Effect.map((traitsLock) => ({
        ...Record.map(traitsLock.disabled, (digest) => `n:${digest}`),
        ...Record.map(traitsLock.enabled, (digest) => `y:${digest}`)
      }))
    )
  })
  const staged = yield* rulings("")
  if (staged === undefined) {
    return
  }
  const [committed, submodules] = yield* Effect.all(
    [
      rulings("HEAD").pipe(Effect.orElseSucceed(() => undefined)),
      GitFiles.CurrentListing.useSync((listing) => listing.submodules)
    ],
    { concurrency: "unbounded" }
  )
  const changed = Array.filter(Record.keys(staged), (file) => staged[file] !== committed?.[file])
  const problems = yield* Effect.forEach(
    Array.filter(submodules, (submodule) => Array.some(changed, String.startsWith(`${submodule}/`))),
    Effect.fnUntraced(function* (submodule) {
      const directory = path.join(root, submodule)
      if (!(yield* GitSubmodule.checkedOut(submodule))) {
        return Array.empty<UnpublishedSubmoduleError.UnpublishedSubmodule>()
      }
      const status = yield* output(directory, ["status", "--porcelain"])
      if (String.isNonEmpty(status)) {
        return [{ submodule, problem: UnpublishedSubmoduleError.SubmoduleProblem.cases.Uncommitted.make({}) }]
      }
      const [head, index, remote] = yield* Effect.all(
        [
          output(directory, ["rev-parse", "HEAD"]),
          output(root, ["rev-parse", `:${submodule}`]),
          git(directory, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"])
        ],
        { concurrency: "unbounded" }
      )
      const commit = yield* pipe(head, S.decodeEffect(GitCommitHash))
      const branch = remote.exit.exitCode === 0 ? String.trim(remote.stdout) : undefined
      const published =
        branch === undefined
          ? output(directory, ["for-each-ref", "--contains", head, "--count=1", "refs/remotes"]).pipe(
              Effect.map(String.isNonEmpty)
            )
          : git(directory, ["merge-base", "--is-ancestor", head, branch]).pipe(
              Effect.map((reachable) => reachable.exit.exitCode === 0)
            )
      return yield* published.pipe(
        Effect.map((reachable) => [
          ...(index === head
            ? []
            : [{ submodule, problem: UnpublishedSubmoduleError.SubmoduleProblem.cases.Unstaged.make({}) }]),
          ...(reachable
            ? []
            : [
                {
                  submodule,
                  problem: UnpublishedSubmoduleError.SubmoduleProblem.cases.Unpushed.make({
                    commit,
                    ...(branch !== undefined && { branch })
                  })
                }
              ])
        ])
      )
    }),
    { concurrency: 4 }
  )
  const unpublished = Array.flatten(problems)
  if (Array.isArrayNonEmpty(unpublished)) {
    return yield* UnpublishedSubmoduleError.UnpublishedSubmoduleError.make({ submodules: unpublished })
  }
}).pipe(Effect.withSpan("Acquisition.verify"))
