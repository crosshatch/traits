import { Effect, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { GitError } from "./GitError.ts"

export interface RunOptions {
  readonly cwd?: string | undefined
}

/** Runs git with the arguments given, and gives what it wrote to stdout. Fails when it exits other than cleanly. */
export const run = Effect.fnUntraced(function* (args: ReadonlyArray<string>, options?: RunOptions) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const handle = yield* spawner.spawn(ChildProcess.make("git", args, options))
  const { stdout, stderr, exitCode } = yield* Effect.all(
    {
      stdout: handle.stdout.pipe(Stream.decodeText, Stream.mkString),
      stderr: handle.stderr.pipe(Stream.decodeText, Stream.mkString),
      exitCode: handle.exitCode
    },
    { concurrency: "unbounded" }
  )
  if (exitCode !== 0) {
    return yield* GitError.make({ args, stderr })
  }
  return stdout
}, Effect.scoped)
