import { Array, Duration, Effect, Layer, Option, pipe, Schema as S, String } from "effect"

import * as Prelude from "../TraitRun/Prelude.ts"
import { runProcess } from "../util/process/runProcess.ts"
import { LocalPaths } from "./LocalPaths.ts"
import type { PreludeAgentConfiguration } from "./TraitsConfig/PreludeAgentConfiguration.ts"

// Enough of what a failed agent printed to say why, without flooding the report.
const reasonLength = 2_000

/** How long an agent stopped for running past its time has to exit, with every process it started, before they are killed. */
const forceKillAfter = Duration.seconds(1)

/** The result claude -p prints: on its own with --output-format json, or last among the messages it prints with --verbose or --output-format stream-json. It holds what was found under result, the cost in US dollars under total_cost_usd, and whether the task failed under is_error and subtype; a failure, such as an API error, is printed here rather than to standard error. */
const ClaudeResult = S.Struct({
  type: S.Literal("result"),
  subtype: S.String,
  is_error: S.Boolean,
  result: S.String.pipe(S.optionalKey),
  total_cost_usd: S.Finite.check(S.isGreaterThanOrEqualTo(0)).pipe(S.optionalKey)
})

/** Text holding one JSON value. */
const Json = S.fromJsonString(S.Unknown)

/** The last result an agent printed as claude -p does, when it printed one: what it printed is one JSON value, an array of them, or one on each line. */
const claudeResultOf = (printed: string) => {
  const values = Option.match(S.decodeOption(Json)(printed), {
    onSome: (value): ReadonlyArray<unknown> => (Array.isArray(value) ? value : [value]),
    onNone: () =>
      pipe(
        printed,
        String.split("\n"),
        Array.map((line) => S.decodeOption(Json)(line)),
        Array.getSomes
      )
  })
  return Array.findLast(values, S.is(ClaudeResult))
}

/** An agent that carries out each task by running the configured command from the workspace root, with the task's instructions on its standard input. What it prints is what the task found, unless it prints a result as claude -p --output-format json does, from which what it found and what it cost are read. A command that fails or reports an error, finds nothing, or runs past its time leaves the trait not assessed; one that runs past its time is stopped with every process it started. */
export const make = Effect.fnUntraced(function* (configuration: PreludeAgentConfiguration) {
  const paths = yield* LocalPaths
  const services = yield* Effect.context<Effect.Services<ReturnType<typeof runProcess>>>()
  const fail = (task: Prelude.PreludeTask, reason: string) =>
    Prelude.PreludeError.make({ traitName: task.trait.name, reason: pipe(reason, String.slice(0, reasonLength)) })
  return {
    carryOut: (task) =>
      runProcess({
        command: configuration.command,
        args: configuration.args,
        cwd: paths.root,
        stdin: Prelude.instructions(task),
        forceKillAfter
      }).pipe(
        Effect.provideContext(services),
        Effect.mapError((error) => fail(task, error.message)),
        Effect.timeoutOrElse({
          duration: Duration.seconds(configuration.timeoutSeconds),
          orElse: () => Effect.fail(fail(task, `The agent took longer than ${configuration.timeoutSeconds} seconds.`))
        }),
        Effect.flatMap(({ exitCode, stderr, stdout }) => {
          const printed = String.trim(stdout)
          const result = claudeResultOf(printed)
          // A result that reports an error says why better than the exit code or standard error.
          if (Option.isSome(result) && (result.value.is_error || result.value.subtype !== "success")) {
            const { result: reported, subtype } = result.value
            const why = (reported === undefined ? String.empty : String.trim(reported)) || String.trim(stderr)
            return Effect.fail(
              fail(task, `The agent reported an error (${subtype})${String.isEmpty(why) ? "." : `: ${why}`}`)
            )
          }
          if (exitCode !== 0) {
            return Effect.fail(fail(task, `The agent exited with ${exitCode}: ${String.trim(stderr) || printed}`))
          }
          const reply = Option.match(result, {
            onNone: (): Prelude.PreludeReply => ({ found: printed }),
            onSome: ({ result: found, total_cost_usd: cost }): Prelude.PreludeReply => ({
              found: found === undefined ? String.empty : String.trim(found),
              cost
            })
          })
          return String.isEmpty(reply.found)
            ? Effect.fail(fail(task, "The agent found nothing to report."))
            : Effect.succeed(reply)
        }),
        Effect.tap(({ found }) => Effect.logDebug(`Prelude of ${task.trait.name} for ${task.file} found:\n${found}`))
      )
  } satisfies Prelude.PreludeAgentService
})

/** Carries out preludes with the configured agent; without one, every prelude is turned away and its trait left not assessed. */
export const layer = (configuration: PreludeAgentConfiguration | undefined) =>
  configuration === undefined ? Layer.empty : Layer.effect(Prelude.PreludeAgent, make(configuration))
