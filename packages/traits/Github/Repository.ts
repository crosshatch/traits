import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import { gh } from "./gh.ts"

/** What gh prints about a repository. */
export type RepositoryView = typeof RepositoryView.Type
export const RepositoryView = S.Struct({
  nameWithOwner: S.String,
  viewerPermission: S.String,
  defaultBranchRef: S.Struct({ name: S.String })
})

/** A repository as the account gh is signed in to sees it. */
export type Repository = typeof Repository.Type
export const Repository = S.Struct({
  name: S.String.annotateKey({ description: "The repository as owner/name." }),
  administrator: S.Boolean.annotateKey({ description: "Whether the account administers the repository." }),
  defaultBranch: S.String
})

/** The repository a Git remote URL names. */
export const repository = Effect.fn("Github.repository")((url: string) =>
  gh(["repo", "view", url, "--json", "nameWithOwner,viewerPermission,defaultBranchRef"]).pipe(
    Effect.flatMap(S.decodeEffect(S.fromJsonString(RepositoryView))),
    Effect.map((view): Repository => ({
      name: view.nameWithOwner,
      administrator: view.viewerPermission === "ADMIN",
      defaultBranch: view.defaultBranchRef.name
    }))
  )
)
