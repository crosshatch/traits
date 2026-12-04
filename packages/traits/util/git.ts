import { Array, Effect, Schema as S, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

export class GitError extends S.TaggedError<GitError>()("GitError", {
  args: S.Array(S.String),
  stderr: S.String
}) {
  override get message() {
    return `git \`${Array.join(this.args, " ")}\` failed: ${String.trim(this.stderr)}`
  }
}

/** Runs git with the arguments given, and gives what it wrote to stdout. Fails when it exits other than cleanly. */
export const git = Effect.fnUntraced(function* (
  args: ReadonlyArray<string>,
  options?: {
    readonly cwd?: string | undefined
  }
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const handle = yield* spawner.spawn(
    ChildProcess.make("git", args, options?.cwd === undefined ? {} : { cwd: options.cwd })
  )
  const [stdout, stderr, exitCode] = yield* Effect.all(
    [
      handle.stdout.pipe(Stream.decodeText, Stream.mkString),
      handle.stderr.pipe(Stream.decodeText, Stream.mkString),
      handle.exitCode
    ],
    { concurrency: "unbounded" }
  )
  if (exitCode !== 0) {
    return yield* GitError.make({ args, stderr })
  }
  return stdout
}, Effect.scoped)
