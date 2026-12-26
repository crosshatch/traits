import { Array, PathFilter, pipe, String } from "effect"

import { GitFiles } from "../Git/index.ts"
import type { WorkspaceDirectory, WorkspacePath } from "../schema/index.ts"

const traitDirectoryPattern = "**/*traits"

const traitDirectoryFilter = PathFilter.select([traitDirectoryPattern], { dot: true })

const fileFilter = PathFilter.select([`${traitDirectoryPattern}/*.md`, "**/*.trait.md"], { dot: true })

/** Whether a workspace-relative path is that of a file that holds a trait: Markdown directly inside *traits directories, or named *.trait.md anywhere. */
export const isFile = (path: WorkspacePath) => !PathFilter.excludes(fileFilter, path)

/** Whether every Markdown file directly inside a workspace-relative directory holds a trait: any directory whose name ends in traits. */
export const isTraitDirectory = (directory: WorkspaceDirectory) => !PathFilter.excludes(traitDirectoryFilter, directory)

/** The path a trait is written to in a directory. Outside a *traits directory only the *.trait.md name marks it as a trait. */
export const file = ({ directory, name }: { readonly directory: WorkspaceDirectory; readonly name: string }) =>
  directory !== "." && isTraitDirectory(directory)
    ? `${directory}/${name}.md`
    : `${directory === "." ? "" : `${directory}/`}${name}.trait.md`

/** The path of a trait written beside another trait file, marked as a trait the way that file is. */
export const sibling = ({ of, name }: { readonly of: WorkspacePath; readonly name: string }) =>
  String.replace(of, /[^/]+$/u, name + (String.endsWith(of, ".trait.md") ? ".trait.md" : ".md"))

/** The directories that already hold traits. Discovered paths use Git separators on every platform. */
export const directoriesWithTraits = (traitFiles: ReadonlyArray<WorkspacePath>): ReadonlyArray<WorkspaceDirectory> =>
  pipe(traitFiles, Array.filter(String.includes("/")), Array.map(String.replace(/\/[^/]+$/u, "")), Array.dedupe)

/** Only directories whose names end in traits can be created. Never write into Git internals. */
export const accepts = ({
  directory,
  existingDirectories
}: {
  readonly directory: WorkspaceDirectory
  readonly existingDirectories: ReadonlyArray<WorkspaceDirectory>
}) =>
  !GitFiles.isInternal(directory) &&
  (directory === "." || existingDirectories.includes(directory) || isTraitDirectory(directory))
