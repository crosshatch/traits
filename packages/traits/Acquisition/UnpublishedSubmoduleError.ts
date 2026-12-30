import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import { pipe } from "effect/Function"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { GitCommitHash } from "../schema/index.ts"

/** Why a fresh clone of the project would not get the traits a submodule holds now. */
export type SubmoduleProblem = typeof SubmoduleProblem.Type
export const SubmoduleProblem = S.TaggedUnion({
  /** The submodule's working tree has changes that are not committed in it. */
  Uncommitted: {},
  /** The commit the submodule has checked out is not the one staged for it in the project. */
  Unstaged: {},
  /** The commit the submodule has checked out is not on its remote's default branch, or on none of its remote-tracking branches when that branch is not known. */
  Unpushed: { commit: GitCommitHash, branch: S.String.pipe(S.optionalKey) }
})

/** One submodule whose traits have rulings being committed, and what keeps a fresh clone from getting them. */
export type UnpublishedSubmodule = typeof UnpublishedSubmodule.Type
export const UnpublishedSubmodule = S.Struct({
  submodule: S.String.annotateKey({ description: "The workspace-relative path of the submodule." }),
  problem: SubmoduleProblem
})

/** The staged configuration changes rulings on traits of submodules whose current state a fresh clone, such as one in CI, would not get. */
export class UnpublishedSubmoduleError extends S.TaggedError<
  UnpublishedSubmoduleError,
  { readonly brand: unique symbol }
>()("UnpublishedSubmoduleError", {
  submodules: S.NonEmptyArray(UnpublishedSubmodule)
}) {
  override get message() {
    return pipe(
      this.submodules,
      Array.map(({ submodule, problem }) =>
        SubmoduleProblem.match(problem, {
          Uncommitted: () =>
            `${submodule} has uncommitted changes. Commit them in ${submodule}, push that commit, then run git add ${submodule}.`,
          Unstaged: () =>
            `The commit checked out in ${submodule} is not the one staged for it. Run git add ${submodule}.`,
          Unpushed: (unpushed) =>
            unpushed.branch === undefined
              ? `The commit checked out in ${submodule} (${pipe(unpushed.commit, String.slice(0, 7))}) is on none of its remote branches. Push it, for example with git -C ${submodule} push origin HEAD:<branch>.`
              : `The commit checked out in ${submodule} (${pipe(unpushed.commit, String.slice(0, 7))}) is not on ${unpushed.branch}, the default branch of its remote. Merge it there, then check out the merged commit in ${submodule} and run git add ${submodule}.`
        })
      ),
      Array.prepend(
        "traits-lock.json changes rulings on traits from submodules whose current state a fresh clone, such as one in CI, would not get."
      ),
      Array.join("\n")
    )
  }

  override get [CliError.userMessage]() {
    return this.message
  }

  override readonly [Runtime.errorExitCode] = 3
}
