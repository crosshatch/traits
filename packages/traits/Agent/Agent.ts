import { type Cause, Context, Duration, Effect, Layer, Ref, Sink, Stream, String } from "effect"
import { ChildProcessSpawner } from "effect/process"

import { GitRoot } from "../Git/index.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { type AgentPermission, CurrentTraitsConfig, presetOf, resolveAgent } from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as AgentCommand from "./AgentCommand.ts"
import { AgentError, AgentErrorReason } from "./AgentError.ts"

export class Agent extends Context.Service<
  Agent,
  {
    /** The name to show for the agent, or undefined when it has no command for this permission. */
    readonly displayName: (permission: AgentPermission) => string | undefined
    /** Whether any run has started an agent process. */
    readonly wasSpawned: Effect.Effect<boolean>
    /** Runs the agent with the prompt and returns its trimmed reply. A read reply must not be empty. */
    readonly run: (request: {
      readonly permission: AgentPermission
      readonly prompt: string
    }) => Effect.Effect<string, AgentError | Cause.TimeoutError>
  }
>()("traits/Agent/Agent") {}

export const layer = Layer.effect(
  Agent,
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const { agent } = yield* CurrentTraitsConfig
    const config = agent === undefined ? undefined : resolveAgent(agent)
    const name = agent === undefined ? "unconfigured" : (presetOf(agent) ?? "custom")
    const timeout = config?.timeout
    const timeoutMs = timeout !== undefined && Duration.isFinite(timeout) ? Duration.toMillis(timeout) : undefined
    const session = yield* TraitsSession.TraitsSession
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const spawned = yield* Ref.make(false)
    return Agent.of({
      displayName: (permission) => (config?.[permission] === undefined ? undefined : config.command),
      wasSpawned: Ref.get(spawned),
      run: Effect.fn("Agent.run")(function* ({ permission, prompt }) {
        yield* Effect.annotateCurrentSpan({
          [TelemetryConstants.TraitsAgentName]: name,
          [TelemetryConstants.TraitsAgentPermission]: permission,
          [TelemetryConstants.TraitsAgentSpawned]: false,
          ...(timeoutMs !== undefined && {
            [TelemetryConstants.TraitsAgentTimeoutMs]: timeoutMs
          })
        })
        const extra = config?.[permission]
        if (config === undefined || extra === undefined) {
          return yield* AgentError.make({ reason: AgentErrorReason.cases.NotConfigured.make({ permission }) })
        }
        const onStderrLine = yield* AgentCommand.AgentLog
        const command = AgentCommand.make({
          command: config.command,
          args: [...config.args, ...extra],
          root,
          sessionId: session.id,
          prompt
        })
        const task = ProcessUtil.run(command, {
          ...(onStderrLine && {
            stderr: Stream.tapSink(Sink.make<string>()(Stream.splitLines, Stream.runForEach(onStderrLine)))
          }),
          onSpawn: Ref.set(spawned, true).pipe(
            Effect.andThen(Effect.annotateCurrentSpan(TelemetryConstants.TraitsAgentSpawned, true))
          )
        }).pipe(
          Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
          Effect.mapError((cause) =>
            AgentError.make({ reason: AgentErrorReason.cases.ProcessFailed.make({ command: config.command, cause }) })
          )
        )
        const { stdout, exit } = yield* timeoutMs === undefined ? task : Effect.timeout(task, timeoutMs)
        const { stderr, exitCode } = exit
        yield* Effect.annotateCurrentSpan(TelemetryConstants.TraitsAgentExitCode, exitCode)
        if (exitCode !== 0) {
          return yield* AgentError.make({
            reason: AgentErrorReason.cases.NonZeroExit.make({ exitCode, diagnostics: String.trim(stderr) })
          })
        }
        const reply = String.trim(stdout)
        if (permission === "read" && String.isEmpty(reply)) {
          return yield* AgentError.make({ reason: AgentErrorReason.cases.EmptyReply.make({}) })
        }
        return reply
      })
    })
  })
)
