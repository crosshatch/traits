import {
  Array,
  Effect,
  identity,
  pipe,
  type PlatformError,
  Predicate,
  Redacted,
  Result,
  Schema as S,
  Stream,
  String
} from "effect"
import { CliError } from "effect/cli"
import { type ChildProcess, ChildProcessSpawner } from "effect/process"

import { ProcessExit } from "../schema/index.ts"

export class ProcessError extends S.TaggedError<ProcessError, { readonly brand: unique symbol }>()("ProcessError", {
  exit: ProcessExit
}) {
  override get message() {
    const { executable, args, exitCode, stderr } = this.exit
    const command = Array.join([executable, ...args], " ")
    const detail = String.trim(stderr)
    return `\`${command}\` exited with code ${exitCode}${String.isNonEmpty(detail) ? `: ${detail}` : ""}`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}

/** Whether a process with this ID exists on this machine, including one this process may not signal. */
export const isAlive = (pid: number) =>
  Result.try(() => process.kill(pid, 0)).pipe(
    Result.match({
      onSuccess: () => true,
      onFailure: (cause) => Predicate.hasProperty(cause, "code") && cause.code === "EPERM"
    })
  )

interface ProcessResult {
  readonly exit: ProcessExit
  readonly stdout: string
}

/** Drain both pipes concurrently, keeping the last 4096 characters of stderr after the caller's transform, which may tap it as it arrives. Mark sensitive arguments with Redacted.make. */
export const run = Effect.fnUntraced(function* (
  command: ChildProcess.StandardCommand,
  {
    onSpawn,
    stderr = identity
  }: {
    readonly onSpawn?: Effect.Effect<void>
    readonly stderr?: (
      diagnostics: Stream.Stream<string, PlatformError.PlatformError>
    ) => Stream.Stream<string, PlatformError.PlatformError>
  } = {}
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const handle = yield* spawner.spawn(command)
  if (onSpawn !== undefined) {
    yield* onSpawn
  }
  return yield* Effect.all(
    {
      stdout: handle.stdout.pipe(Stream.decodeText, Stream.mkString),
      stderr: handle.stderr.pipe(
        Stream.decodeText,
        stderr,
        Stream.runFold(
          () => "",
          (tail, chunk) => String.takeRight(tail + chunk, 4096)
        )
      ),
      exitCode: handle.exitCode
    },
    { concurrency: "unbounded" }
  ).pipe(
    Effect.map(({ stdout, ...status }) => ({
      exit: {
        executable: command.command,
        args: Array.map(command.args, (arg) => (Redacted.isRedacted(arg) ? "<redacted>" : arg)),
        ...status
      },
      stdout
    }))
  )
}, Effect.scoped)

/** Return raw stdout on success or fail with the command's exit status and stderr tail. */
export const checked = Effect.flatMap(({ exit, stdout }: ProcessResult) =>
  exit.exitCode === 0
    ? Effect.succeed(stdout)
    : pipe({ _tag: "ProcessError" as const, exit }, S.decodeEffect(ProcessError), Effect.flatten)
)
