import {
  Array,
  type Cause,
  Context,
  Data,
  Duration,
  Effect,
  Layer,
  type PlatformError,
  Ref,
  Runtime,
  Stream,
  String
} from "effect"
import { CliError } from "effect/cli"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import * as Display from "../Cli/Display.ts"
import * as Progress from "../Cli/Progress.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { type AgentPermission, type AgentPreset, agentPresets, CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"

export class AgentError extends Data.TaggedError("AgentError")<{
  readonly message: string
  readonly diagnostics?: string | undefined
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
      readonly verbose?: boolean | undefined
    }) => Effect.Effect<string, AgentError>
  }
>()("traits/Agent/Agent") {}

const agentNames: Record<AgentPreset, string> = {
  claude: "Claude Code",
  codex: "Codex",
  copilot: "GitHub Copilot",
  grok: "Grok",
  opencode: "OpenCode"
}

export class AgentSpawned extends Context.Service<AgentSpawned, Ref.Ref<boolean>>()(
  "traits/Agent/Agent/AgentSpawned"
) {}

export const layer = Layer.effect(
  Agent,
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const { agent } = yield* CurrentTraitsConfig
    const config = typeof agent === "string" ? agentPresets[agent] : agent
    const session = yield* TraitsSession.TraitsSession
    const spawned = yield* AgentSpawned
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    return Agent.of({
      run: ({ permission, prompt, verbose }) => {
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
            extendEnv: true,
            env: { [TraitsSession.envKey]: session.id },
            stdout: "pipe",
            stderr: verbose === true ? "inherit" : "pipe",
            stdin: Array.contains(args, "{prompt}") ? "ignore" : Stream.make(new TextEncoder().encode(prompt)),
            // On timeout or cancellation, give the agent time to exit after SIGTERM before sending SIGKILL.
            forceKillAfter: "2 seconds"
          }
        )
        const name = typeof agent === "string" ? agentNames[agent] : config.command
        const run = Effect.gen(function* () {
          const handle = yield* spawner.spawn(command)
          yield* Ref.set(spawned, true)
          const [reply, exitCode, diagnostics] = yield* Effect.all(
            [
              handle.stdout.pipe(Stream.decodeText, Stream.mkString, Effect.map(String.trim)),
              handle.exitCode,
              handle.stderr.pipe(
                Stream.decodeText,
                Stream.runFold(
                  () => "",
                  (tail, chunk) => String.takeRight(`${tail}${chunk}`, 4096)
                ),
                Effect.map(String.trim)
              )
            ],
            { concurrency: "unbounded" }
          )
          if (exitCode !== 0) {
            return yield* new AgentError({ message: `Agent exited with code ${exitCode}.`, diagnostics })
          }
          if (permission === "read" && reply.length === 0)
            return yield* new AgentError({ message: "Agent returned an empty reply." })
          return reply
        }).pipe(
          Effect.scoped,
          (task) => Progress.track(task, name, verbose === false),
          Effect.tapErrorTag("AgentError", ({ diagnostics }) =>
            diagnostics === undefined || diagnostics.length === 0 ? Effect.void : Display.diagnostic(diagnostics)
          ),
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
).pipe(Layer.provideMerge(Layer.effect(AgentSpawned, Ref.make(false))))
