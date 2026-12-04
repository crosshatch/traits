import { Console, Effect, Schema as S, Stdio, Stream } from "effect"
import { Command } from "effect/cli"

import * as TurnCapture from "../TurnCapture.ts"

const Input = S.Struct({ userMessages: S.Array(S.String) }).pipe(S.fromJsonString)

const Output = TurnCapture.TurnCapture.pipe(S.fromJsonString)

export const capture = Command.make(
  "capture",
  {},
  Effect.fnUntraced(function* () {
    const stdio = yield* Stdio.Stdio
    const { userMessages } = yield* stdio.stdin.pipe(
      Stream.decodeText(),
      Stream.mkString,
      Effect.flatMap(S.decodeEffect(Input))
    )
    yield* TurnCapture.draft(userMessages).pipe(Effect.flatMap(S.encodeEffect(Output)), Effect.flatMap(Console.log))
  }, Effect.provide(TurnCapture.layer))
).pipe(
  Command.withDescription(
    'Draft capture candidates from {"userMessages": [...]} on stdin and print them as JSON, for harness hooks'
  )
)
