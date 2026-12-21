import { Array, pipe, String } from "effect"

import { isTraitFilePath } from "../schema/TraitFilePath.ts"
import type { WorkspaceDirectory } from "../schema/WorkspaceDirectory.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"

/** Discovered paths use Git separators on every platform. */
export const directories = (files: ReadonlyArray<WorkspacePath>): ReadonlyArray<WorkspaceDirectory> =>
  pipe(files, Array.filter(String.includes("/")), Array.map(String.replace(/\/[^/]+$/u, "")), Array.dedupe)

/** Only dedicated collections can be created. Never write into Git internals. */
export const isDestination = (directory: WorkspaceDirectory, choices: ReadonlyArray<WorkspaceDirectory>) =>
  !/(?:^|\/)(?:\.git|\.worktrees)(?:\/|$)/iu.test(directory) &&
  (directory === "." || choices.includes(directory) || isTraitFilePath(`${directory}/example.md`))
