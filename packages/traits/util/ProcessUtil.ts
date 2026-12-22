import { Array, Effect, Function, type PlatformError, Predicate, Redacted, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { ProcessError } from "../schema/ProcessError.ts"

/** Whether a process with this ID exists on this machine, including one this process may not signal. */
export const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (cause) {
    return Predicate.hasProperty(cause, "code") && cause.code === "EPERM"
  }
}

interface RunOptions {
  readonly onSpawn?: Effect.Effect<void>
  /** Keep only the last N characters of stderr. Defaults to 4096. */
  readonly stderrLimit?: number
}

interface ProcessResult {
  readonly executable: string
  readonly args: ReadonlyArray<string>
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: ChildProcessSpawner.ExitCode
}

type RunEffect = Effect.Effect<ProcessResult, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner>

/** Drain both pipes concurrently. Mark sensitive arguments with Redacted.make. */
export const run: {
  (options?: RunOptions): (command: ChildProcess.StandardCommand) => RunEffect
  (command: ChildProcess.StandardCommand, options?: RunOptions): RunEffect
} = Function.dual(
  (args) => ChildProcess.isCommand(args[0]),
  Effect.fnUntraced(function* (
    command: ChildProcess.StandardCommand,
    { onSpawn, stderrLimit = 4096 }: RunOptions = {}
  ) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const handle = yield* spawner.spawn(command)
    if (onSpawn !== undefined) yield* onSpawn
    const output = yield* Effect.all(
      {
        stdout: handle.stdout.pipe(Stream.decodeText, Stream.mkString),
        stderr: handle.stderr.pipe(
          Stream.decodeText,
          Stream.runFold(
            () => "",
            (tail, chunk) => String.takeRight(tail + chunk, stderrLimit)
          )
        ),
        exitCode: handle.exitCode
      },
      { concurrency: "unbounded" }
    )
    return {
      executable: command.command,
      args: Array.map(command.args, (arg) => (Redacted.isRedacted(arg) ? "<redacted>" : arg)),
      ...output
    }
  }, Effect.scoped)
)

/** Return raw stdout on success or fail with the command's exit status and stderr tail. */
export const checked = Effect.flatMap(({ executable, args, stdout, stderr, exitCode }: ProcessResult) =>
  exitCode === 0 ? Effect.succeed(stdout) : ProcessError.make({ executable, args, exitCode, stderr })
)
