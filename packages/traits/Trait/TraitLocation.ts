import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as PathFilter from "effect/PathFilter"
import * as String from "effect/String"

import type { WorkspaceDirectory, WorkspacePath } from "../schema/index.ts"

const traitDirectoryPattern = "**/*traits"

/** Whether a workspace-relative path is that of a file that holds a trait: Markdown directly inside *traits directories. */
export const isFile = (path: WorkspacePath) =>
  !PathFilter.excludes(PathFilter.select([`${traitDirectoryPattern}/*.md`], { dot: true }), path)

/** Whether every Markdown file directly inside a workspace-relative directory holds a trait: any directory whose name ends in traits. */
export const isTraitDirectory = (directory: WorkspaceDirectory) =>
  !PathFilter.excludes(PathFilter.select([traitDirectoryPattern], { dot: true }), directory)

/** The path a trait is written to in a *traits directory. */
export const file = (location: { readonly directory: WorkspacePath; readonly name: string }) =>
  `${location.directory}/${location.name}.md`

/** The path of a trait written beside another trait file. */
export const sibling = (location: { readonly of: WorkspacePath; readonly name: string }) =>
  String.replace(location.of, /[^/]+$/u, `${location.name}.md`)

/** The directories that already hold traits. Discovered paths use Git separators on every platform. */
export const directoriesWithTraits = (traitFiles: ReadonlyArray<WorkspacePath>): ReadonlyArray<WorkspaceDirectory> =>
  pipe(traitFiles, Array.filter(String.includes("/")), Array.map(String.replace(/\/[^/]+$/u, "")), Array.dedupe)
