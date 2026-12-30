import * as S from "effect/Schema"

/** A canonical, slash-separated path relative to the workspace root. */
export type WorkspacePath = typeof WorkspacePath.Type
export const WorkspacePath = S.String.check(
  S.isPattern(/^(?![A-Za-z]:)(?!(?:[\s\S]*\/)?\.{1,2}(?:\/|$))[^/\\\0]+(?:\/[^/\\\0]+)*$/u, {
    message: "Expected a workspace-relative path without empty, dot or parent components."
  })
).annotate({ identifier: "WorkspacePath" })
