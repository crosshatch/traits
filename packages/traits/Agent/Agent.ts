import {
  Array,
  type Cause,
  Context,
  Data,
  Duration,
  Effect,
  Layer,
  type PlatformError,
  Runtime,
  type Sink,
  Stream,
  String
} from "effect"
import { CliError } from "effect/cli"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { GitRoot } from "../Git/GitRoot.ts"
import { type AgentPermission, agentPresets, CurrentTraitsConfig } from "../TraitsConfig/index.ts"

export class AgentError extends Data.TaggedError("AgentError")<{
  readonly message: string
  readonly cause?: PlatformError.PlatformError | Cause.TimeoutError
}> {
  override get [CliError.userMessage]() {
    return this.message
  }
  override readonly [Runtime.errorExitCode] = 2
}

export class Agent extends Context.Service<
  Agent,
  {
    readonly run: (request: {
      readonly permission: AgentPermission
      readonly prompt: string
      /** Forward a review reply as it arrives. Prelude replies stay private. */
      readonly stdout?: Sink.Sink<void, Uint8Array, never, PlatformError.PlatformError>
    }) => Effect.Effect<string, AgentError>
  }
>()("traits/Agent/Agent") {}

export const layer = Layer.effect(
  Agent,
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const { agent } = yield* CurrentTraitsConfig
    const config = typeof agent === "string" ? agentPresets[agent] : agent
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    return Agent.of({
      run: ({ permission, prompt, stdout }) => {
        const extra = config?.[permission]
        if (config === undefined || extra === undefined) {
          return new AgentError({
            message: `No agent configured for ${permission}. Configure an agent with ${permission} access in traits.json.`
          })
        }
        const args = [...config.args, ...extra]
        const command = ChildProcess.make(
          config.command,
          Array.map(args, (arg) => (arg === "{prompt}" ? prompt : arg)),
          {
            cwd: root,
            stdout: "pipe",
            stderr: "inherit",
            stdin: Array.contains(args, "{prompt}") ? "ignore" : Stream.make(new TextEncoder().encode(prompt)),
            // On timeout or cancellation, give the agent time to exit after SIGTERM before sending SIGKILL.
            forceKillAfter: "2 seconds"
          }
        )
        const run = Effect.gen(function* () {
          const handle = yield* spawner.spawn(command)
          const output = stdout === undefined ? handle.stdout : handle.stdout.pipe(Stream.tapSink(stdout))
          const [reply, exitCode] = yield* Effect.all(
            [output.pipe(Stream.decodeText, Stream.mkString, Effect.map(String.trim)), handle.exitCode],
            { concurrency: "unbounded" }
          )
          if (exitCode !== 0) return yield* new AgentError({ message: `Agent exited with code ${exitCode}.` })
          if (permission === "read" && reply.length === 0)
            return yield* new AgentError({ message: "Agent returned an empty reply." })
          return reply
        }).pipe(
          Effect.scoped,
          Effect.catchTag(
            "PlatformError",
            (cause) => new AgentError({ message: `Could not run agent ${config.command}. ${cause.message}`, cause })
          )
        )
        const { timeout } = config
        if (timeout === undefined) return run
        return run.pipe(
          Effect.timeout(timeout),
          Effect.catchTag(
            "TimeoutError",
            (cause) =>
              new AgentError({ message: `Agent ${config.command} timed out after ${Duration.format(timeout)}.`, cause })
          )
        )
      }
    })
  })
)
