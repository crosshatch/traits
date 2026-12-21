import { Schema as S } from "effect"

import { WorkspacePath } from "./WorkspacePath.ts"

/** A workspace-relative directory path, including "." for the workspace root. */
export type WorkspaceDirectory = typeof WorkspaceDirectory.Type
export const WorkspaceDirectory = S.Union([WorkspacePath, S.Literal(".")])
