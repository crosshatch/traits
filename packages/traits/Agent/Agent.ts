import { Array, Context, Effect, Layer, Match, Predicate, Ref, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import * as Display from "../Cli/Display.ts"
import * as Progress from "../Cli/Progress.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { type AgentPermission, agentPresets, CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import { AgentError, AgentErrorReason } from "./AgentError.ts"

export { AgentError, AgentErrorReason } from "./AgentError.ts"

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

export class AgentSpawned extends Context.Service<AgentSpawned, Ref.Ref<boolean>>()(
  "traits/Agent/Agent/AgentSpawned"
) {}

export const layer = Layer.effect(
  Agent,
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const { agent } = yield* CurrentTraitsConfig
    const config = typeof agent === "string" ? { timeout: undefined, ...agentPresets[agent] } : agent
    const session = yield* TraitsSession.TraitsSession
    const spawned = yield* AgentSpawned
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    return Agent.of({
      run: Effect.fn("Agent.run")(function* ({ permission, prompt, verbose }) {
        yield* Effect.annotateCurrentSpan(
          TelemetryConstants.TraitsAgentName,
          Match.value(agent).pipe(
            Match.when(Match.string, (name) => name),
            Match.when(Predicate.isUndefined, () => "unconfigured"),
            Match.orElse(() => "custom")
          )
        )
        const extra = config?.[permission]
        if (config === undefined || extra === undefined) {
          return yield* AgentError.make({ reason: AgentErrorReason.cases.NotConfigured.make({ permission }) })
        }
        const displayName = Predicate.hasProperty(config, "displayName") ? config.displayName : config.command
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
        const agentSpan = yield* Effect.currentSpan.pipe(Effect.orElseSucceed(() => undefined))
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
          agentSpan?.attribute(TelemetryConstants.TraitsAgentExitCode, exitCode)
          if (exitCode !== 0) {
            return yield* AgentError.make({
              reason: AgentErrorReason.cases.NonZeroExit.make({ exitCode, diagnostics })
            })
          }
          if (permission === "read" && reply.length === 0)
            return yield* AgentError.make({ reason: AgentErrorReason.cases.EmptyReply.make({}) })
          return reply
        }).pipe(
          Effect.scoped,
          (task) => Progress.track(task, displayName, verbose === false),
          Effect.tapErrorTag("AgentError", ({ reason }) =>
            reason._tag === "NonZeroExit" && reason.diagnostics.length > 0
              ? Display.diagnostic(reason.diagnostics)
              : Effect.void
          ),
          Effect.catchTag("PlatformError", (cause) =>
            AgentError.make({ reason: AgentErrorReason.cases.ProcessFailed.make({ command: config.command, cause }) })
          )
        )
        const { timeout } = config
        if (timeout === undefined) return yield* run
        return yield* run.pipe(
          Effect.timeout(timeout),
          Effect.catchTag("TimeoutError", (cause) =>
            AgentError.make({
              reason: AgentErrorReason.cases.TimedOut.make({ command: config.command, timeout, cause })
            })
          )
        )
      })
    })
  })
).pipe(Layer.provideMerge(Layer.effect(AgentSpawned, Ref.make(false))))
