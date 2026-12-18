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
  Stream,
  String
} from "effect"
import { CliError } from "effect/cli"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { GitRoot } from "../Git/GitRoot.ts"
import { type AgentPermission, agentPresets, CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as ClaudeOutput from "./ClaudeOutput.ts"

export class AgentError extends Data.TaggedError("AgentError")<{
  readonly message: string
  readonly stderr?: string
  readonly cause?: PlatformError.PlatformError | Cause.TimeoutError
}> {
  override get [CliError.userMessage]() {
    const { message, stderr = "" } = this
    return stderr.length === 0 ? message : `${message}\n${stderr}`
  }
  override readonly [Runtime.errorExitCode] = 2
}

export type Activity = "read" | "search" | "edit"

export class Agent extends Context.Service<
  Agent,
  {
    readonly run: (request: {
      readonly permission: AgentPermission
      readonly prompt: string
      readonly onTool?: (activity: Activity) => void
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
      run: ({ permission, prompt, onTool }) => {
        const extra = config?.[permission]
        if (config === undefined || extra === undefined) {
          return new AgentError({
            message: `No agent configured for ${permission}. Configure an agent with ${permission} access in traits.json.`
          })
        }
        const args = [...config.args, ...extra]
        const progress = agent === "claude" && permission === "edit" ? onTool : undefined
        if (progress !== undefined) args.push("--verbose", "--output-format", "stream-json")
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
          const output = handle.stdout.pipe(Stream.decodeText)
          const { stdout, stderr, exitCode } = yield* Effect.all(
            {
              stdout:
                progress === undefined
                  ? output.pipe(
                      Stream.mkString,
                      Effect.map((reply) => ({ reply, failed: false }))
                    )
                  : ClaudeOutput.read(output, progress),
              stderr: handle.stderr.pipe(Stream.decodeText, Stream.mkString),
              exitCode: handle.exitCode
            },
            { concurrency: "unbounded" }
          )
          const reply = String.trim(stdout.reply)
          if (stdout.failed) return yield* new AgentError({ message: reply || "Claude failed.", stderr })
          if (exitCode !== 0 || reply.length === 0) {
            const message = exitCode !== 0 ? `Agent exited with code ${exitCode}.` : "Agent returned an empty reply."
            return yield* new AgentError({ message, stderr })
          }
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
