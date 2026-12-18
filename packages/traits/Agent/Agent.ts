import { Array, type Cause, Context, Data, Effect, Layer, type PlatformError, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { GitRoot } from "../Git/GitRoot.ts"
import { type AgentPermission, agentPresets, CurrentTraitsConfig } from "../TraitsConfig/index.ts"

export class AgentError extends Data.TaggedError("AgentError")<{
  readonly message: string
  readonly stderr?: string
}> {}

export class Agent extends Context.Service<
  Agent,
  {
    readonly run: (request: {
      readonly permission: AgentPermission
      readonly prompt: string
    }) => Effect.Effect<string, AgentError | PlatformError.PlatformError | Cause.TimeoutError>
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
      run: ({ permission, prompt }) => {
        const extra = config?.[permission]
        if (config === undefined || extra === undefined) {
          return Effect.fail(new AgentError({ message: `No agent configured for ${permission}.` }))
        }
        const args = [...config.args, ...extra]
        const command = ChildProcess.make(
          config.command,
          Array.map(args, (arg) => (arg === "{prompt}" ? prompt : arg)),
          {
            cwd: root,
            stdin: Array.contains(args, "{prompt}") ? "ignore" : Stream.make(new TextEncoder().encode(prompt)),
            // On timeout or cancellation, give the agent time to exit after SIGTERM before sending SIGKILL.
            forceKillAfter: "2 seconds"
          }
        )
        const run = Effect.gen(function* () {
          const handle = yield* spawner.spawn(command)
          const { stdout, stderr, exitCode } = yield* Effect.all(
            {
              stdout: handle.stdout.pipe(Stream.decodeText, Stream.mkString),
              stderr: handle.stderr.pipe(Stream.decodeText, Stream.mkString),
              exitCode: handle.exitCode
            },
            { concurrency: "unbounded" }
          )
          const reply = String.trim(stdout)
          if (exitCode !== 0 || reply.length === 0) {
            return yield* new AgentError({
              message: exitCode !== 0 ? `Agent exited with code ${exitCode}.` : "Agent returned an empty reply.",
              stderr
            })
          }
          return reply
        }).pipe(Effect.scoped)
        return config.timeout === undefined ? run : Effect.timeout(run, config.timeout)
      }
    })
  })
)
