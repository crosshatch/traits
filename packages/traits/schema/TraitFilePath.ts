import { PathFilter } from "effect"

const filePaths = PathFilter.select(["**/*traits/*.md", "**/*.trait.md"], { dot: true })

/** Whether a workspace-relative path is that of a file that holds a trait: one directly inside a directory whose name ends in traits, or one named *.trait.md anywhere. */
export const isTraitFilePath = (path: string) => !PathFilter.excludes(filePaths, path)
