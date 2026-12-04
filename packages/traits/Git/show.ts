import { run, type RunOptions } from "./run.ts"

/** The text of a file as of a commit. */
export const show = (commit: string, path: string, options?: RunOptions) => run(["show", `${commit}:${path}`], options)
