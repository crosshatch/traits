import * as Effect from "effect/Effect"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { gh } from "./gh.ts"

/** How far a pull request got. */
export type PullRequestState = typeof PullRequestState.Type
export const PullRequestState = S.Literals(["OPEN", "MERGED", "CLOSED"])

/** A pull request and how far it got. */
export type PullRequest = typeof PullRequest.Type
export const PullRequest = S.Struct({
  url: S.String,
  state: PullRequestState
})

/** The latest pull request from a branch of a repository, if there is one. */
export const pullRequest = Effect.fn("Github.pullRequest")(
  (params: { readonly repository: string; readonly head: string }) =>
    gh([
      "pr",
      "list",
      "--repo",
      params.repository,
      "--head",
      params.head,
      "--state",
      "all",
      "--limit",
      "1",
      "--json",
      "url,state"
    ]).pipe(
      Effect.flatMap(S.decodeEffect(PullRequest.pipe(S.Array, S.fromJsonString))),
      Effect.map((found) => found[0])
    )
)

/** Opens a pull request from a pushed branch. */
export const open = Effect.fn("Github.open")(
  (params: {
    readonly repository: string
    readonly head: string
    readonly base: string
    readonly title: string
    readonly body: string
  }) =>
    gh([
      "pr",
      "create",
      "--repo",
      params.repository,
      "--head",
      params.head,
      "--base",
      params.base,
      "--title",
      params.title,
      "--body",
      params.body
    ]).pipe(Effect.map((stdout): PullRequest => ({ url: String.trim(stdout), state: "OPEN" })))
)

/** Merges a pull request by squashing, or adds it to the merge queue of a repository that has one. */
export const merge = Effect.fn("Github.merge")((url: string) =>
  gh(["pr", "merge", url, "--squash"]).pipe(Effect.asVoid)
)
