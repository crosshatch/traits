import * as S from "effect/Schema"

/** How a process ended: the command that ran, its exit status and the tail of its stderr. */
export type ProcessExit = typeof ProcessExit.Type
export const ProcessExit = S.Struct({
  executable: S.String,
  args: S.Array(S.String),
  exitCode: S.Int,
  stderr: S.String
})
