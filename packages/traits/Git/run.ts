import { Effect, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { Repository } from "../Repository.ts"
import { GitError } from "./GitError.ts"

/** Runs git in the repository with the arguments given, and gives what it wrote to stdout. Fails when it exits other than cleanly. */
export const run = Effect.fnUntraced(function* (args: ReadonlyArray<string>) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const { root } = yield* Repository
  const handle = yield* spawner.spawn(ChildProcess.make("git", args, { cwd: root }))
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
