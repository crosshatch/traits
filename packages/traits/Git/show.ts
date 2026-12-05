import { run } from "./run.ts"

/** The text of a file as of a commit. */
export const show = (commit: string, path: string) => run(["show", `${commit}:${path}`])
