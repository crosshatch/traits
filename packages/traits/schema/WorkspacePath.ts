import { Schema as S } from "effect"

/** A canonical, slash-separated path relative to the workspace root. */
export type WorkspacePath = typeof WorkspacePath.Type
export const WorkspacePath = S.String.check(
  S.isPattern(/^(?![A-Za-z]:)(?!(?:.*\/)?\.{1,2}(?:\/|$))[^/\\\0]+(?:\/[^/\\\0]+)*$/su, {
    message: "Expected a workspace-relative path without empty, dot or parent components."
  })
)
