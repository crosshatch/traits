import * as ChildProcess from "effect/process/ChildProcess"

import * as ProcessUtil from "../util/ProcessUtil.ts"

/** Runs gh as the account it is signed in to, failing unless the command succeeds, and gives what it printed. */
export const gh = (args: ReadonlyArray<string>) =>
  ChildProcess.make("gh", args).pipe(ProcessUtil.run, ProcessUtil.checked)
