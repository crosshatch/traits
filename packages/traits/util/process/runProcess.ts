import { type Duration, Effect, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

/** Runs a command to completion in a directory, and returns what it printed and its exit code. The variables are added to the process's own environment. When it is stopped before it ends, it is sent SIGTERM with every process it started, and after forceKillAfter, when given, SIGKILL. */
export const runProcess = <E = never, R = never>(options: {
  readonly command: string
  readonly args: ReadonlyArray<string>
  readonly cwd: string
  readonly env?: Readonly<Record<string, string>>
  /** Text written to the command's standard input, which is then closed; nothing when omitted. */
  readonly stdin?: string
  /** How long a stopped command has to exit before it is killed; it is waited for however long it takes when omitted. */
  readonly forceKillAfter?: Duration.Input
  /** Runs beside the command with its process id; when it fails, the command is stopped and fails with it. */
  readonly watch?: (pid: ChildProcessSpawner.ProcessId) => Effect.Effect<never, E, R>
}) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const handle = yield* spawner.spawn(
      ChildProcess.make(options.command, options.args, {
        cwd: options.cwd,
        env: options.env ?? {},
        extendEnv: true,
        ...(options.stdin === undefined ? {} : { stdin: Stream.encodeText(Stream.make(options.stdin)) }),
        forceKillAfter: options.forceKillAfter
      })
    )
    const ran = Effect.all(
      [
        Stream.mkString(Stream.decodeText(handle.stdout)),
        Stream.mkString(Stream.decodeText(handle.stderr)),
        handle.exitCode
      ],
      { concurrency: "unbounded" }
    )
    const [stdout, stderr, exitCode] = yield* options.watch === undefined
      ? ran
      : Effect.raceFirst(ran, options.watch(handle.pid))
    return { stdout, stderr, exitCode }
  }).pipe(Effect.scoped)
