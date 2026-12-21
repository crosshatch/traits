import { PathFilter } from "effect"

const filePaths = PathFilter.select(["traits/**/*.md", "**/*traits/*.md", "**/*.trait.md"], { dot: true })

/** Whether a workspace-relative path is that of a file that holds a trait: Markdown under the top-level traits/ tree, directly inside *traits directories, or named *.trait.md anywhere. */
export const isTraitFilePath = (path: string) => !PathFilter.excludes(filePaths, path)
