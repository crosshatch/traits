import { Array, PathFilter, pipe, String } from "effect"

import * as GitFiles from "../Git/GitFiles.ts"
import type { WorkspaceDirectory, WorkspacePath } from "../schema/index.ts"

const collectionPatterns = ["traits/**", "**/*traits"]

const collectionFilter = PathFilter.select(collectionPatterns, { dot: true })

const fileFilter = PathFilter.select(
  [...Array.map(collectionPatterns, (pattern) => `${pattern}/*.md`), "**/*.trait.md"],
  { dot: true }
)

/** Whether a workspace-relative path is that of a file that holds a trait: Markdown under the top-level traits/ tree, directly inside *traits directories, or named *.trait.md anywhere. */
export const isFile = (path: WorkspacePath) => !PathFilter.excludes(fileFilter, path)

/** Whether every Markdown file directly inside a workspace-relative directory holds a trait: the top-level traits/ tree or any *traits directory. */
export const isCollection = (directory: WorkspaceDirectory) => !PathFilter.excludes(collectionFilter, directory)

/** The directories that already hold traits. Discovered paths use Git separators on every platform. */
export const collections = (traitFiles: ReadonlyArray<WorkspacePath>): ReadonlyArray<WorkspaceDirectory> =>
  pipe(traitFiles, Array.filter(String.includes("/")), Array.map(String.replace(/\/[^/]+$/u, "")), Array.dedupe)

/** Only dedicated collections can be created. Never write into Git internals. */
export const accepts = ({
  directory,
  collections
}: {
  readonly directory: WorkspaceDirectory
  readonly collections: ReadonlyArray<WorkspaceDirectory>
}) =>
  !GitFiles.isInternal(directory) && (directory === "." || collections.includes(directory) || isCollection(directory))
