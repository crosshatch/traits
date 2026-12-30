import type * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as Ref from "effect/Ref"
import * as Sink from "effect/Sink"
import * as Stream from "effect/Stream"
import * as String from "effect/String"

import { GitRoot } from "../Git/index.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { CurrentTraitsConfig, presetOf, resolveAgent } from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as AgentCommand from "./AgentCommand.ts"
import { AgentError, AgentErrorReason } from "./AgentError.ts"

export class Agent extends Context.Service<
  Agent,
  {
    /** The name to show for the agent, or undefined when none is configured. */
    readonly displayName: string | undefined
    /** Whether any run has started an agent process. */
    readonly wasSpawned: Effect.Effect<boolean>
    /** Runs the agent with the prompt and returns its trimmed reply, which must not be empty. */
    readonly run: (prompt: string) => Effect.Effect<string, AgentError | Cause.TimeoutError>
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
      displayName: config?.command,
      wasSpawned: Ref.get(spawned),
      run: Effect.fn("Agent.run")(function* (prompt) {
        yield* Effect.annotateCurrentSpan({
          [TelemetryConstants.TraitsAgentName]: name,
          [TelemetryConstants.TraitsAgentSpawned]: false,
          ...(timeoutMs !== undefined && {
            [TelemetryConstants.TraitsAgentTimeoutMs]: timeoutMs
          })
        })
        if (config === undefined) {
          return yield* AgentError.make({ reason: AgentErrorReason.cases.NotConfigured.make({}) })
        }
        const onStderrLine = yield* AgentCommand.AgentLog
        const command = AgentCommand.make({
          command: config.command,
          args: config.args,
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
        if (String.isEmpty(reply)) {
          return yield* AgentError.make({ reason: AgentErrorReason.cases.EmptyReply.make({}) })
        }
        return reply
      })
    })
  })
)
