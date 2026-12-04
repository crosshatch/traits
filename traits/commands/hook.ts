import { Array, Console, Effect, FileSystem, Schema as S, Stdio, Stream } from "effect"
import { Command } from "effect/cli"

import * as ClaudeTranscript from "../_util/ClaudeTranscript.ts"
import * as TurnCapture from "../TurnCapture.ts"

const StopInput = S.Struct({
  transcript_path: S.String,
  stop_hook_active: S.Boolean.pipe(S.optional)
}).pipe(S.fromJsonString)

const StopOutput = S.Struct({ decision: S.Literal("block"), reason: S.String }).pipe(S.fromJsonString)

const claudeCodeStop = Command.make(
  "claude-code-stop",
  {},
  Effect.fnUntraced(function* () {
    const stdio = yield* Stdio.Stdio
    const fs = yield* FileSystem.FileSystem
    const input = yield* stdio.stdin.pipe(
      Stream.decodeText(),
      Stream.mkString,
      Effect.flatMap(S.decodeEffect(StopInput))
    )
    // Claude Code sets this once a Stop hook has already sent the agent back, so each turn gets one follow-up.
    if (input.stop_hook_active === true) return
    const turn = yield* fs.readFileString(input.transcript_path).pipe(Effect.map(ClaudeTranscript.lastTurn))
    if (turn.captured || !Array.isReadonlyArrayNonEmpty(turn.userMessages)) return
    const { message } = yield* TurnCapture.draft(turn.userMessages).pipe(Effect.provide(TurnCapture.layer))
    if (message === undefined) return
    yield* S.encodeEffect(StopOutput)({ decision: "block", reason: message }).pipe(Effect.flatMap(Console.log))
  })
).pipe(
  Command.withDescription(
    "Claude Code Stop hook: send the agent back with drafted capture candidates when a turn made no derive_trait call"
  )
)

export const hook = Command.make("hook").pipe(
  Command.withDescription("Harness hooks that enforce trait capture when a turn ends"),
  Command.withSubcommands([claudeCodeStop])
)
