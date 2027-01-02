import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as String from "effect/String"

import type { WorkspaceDirectory, WorkspacePath } from "../schema/index.ts"

/** Trait files can live anywhere in the workspace. */
export const isFile = (path: WorkspacePath) => String.endsWith(path, ".trait")

/** The workspace-relative path of a new trait. */
export const file = (location: { readonly directory: WorkspaceDirectory; readonly name: string }) =>
  location.directory === "." ? `${location.name}.trait` : `${location.directory}/${location.name}.trait`

/** The path of a trait written beside another trait file. */
export const sibling = (location: { readonly of: WorkspacePath; readonly name: string }) =>
  String.replace(location.of, /[^/]+$/u, `${location.name}.trait`)

/** The directories that already hold traits. Discovered paths use Git separators on every platform. */
export const directoriesWithTraits = (traitFiles: ReadonlyArray<WorkspacePath>): ReadonlyArray<WorkspaceDirectory> =>
  pipe(
    traitFiles,
    Array.map((path) => (String.includes(path, "/") ? String.replace(path, /\/[^/]+$/u, "") : ".")),
    Array.dedupe
  )
