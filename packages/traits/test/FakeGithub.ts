import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Predicate from "effect/Predicate"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as S from "effect/Schema"

/**
 * A process spawner whose gh prints what answer gives for its arguments, or fails when answer gives undefined. Every
 * other command runs on the spawner given, and so do the commands answer itself runs.
 */
export const layer = <E>(params: {
  readonly spawner: ChildProcessSpawner.ChildProcessSpawner["Service"]
  readonly answer: (
    args: ReadonlyArray<string>
  ) => Effect.Effect<string | undefined, E, ChildProcessSpawner.ChildProcessSpawner>
}) =>
  Layer.succeed(
    ChildProcessSpawner.ChildProcessSpawner,
    ChildProcessSpawner.make((command) =>
      command._tag === "StandardCommand" && command.command === "gh"
        ? params.answer(Array.filter(command.args, Predicate.isString)).pipe(
            Effect.flatMap((stdout) =>
              stdout === undefined ? Effect.undefined : pipe(stdout, S.encodeEffect(S.fromJsonString(S.String)))
            ),
            Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, params.spawner),
            Effect.orDie,
            Effect.flatMap((stdout) =>
              params.spawner.spawn(
                ChildProcess.make(process.execPath, [
                  "-e",
                  stdout === undefined
                    ? 'process.stderr.write("The merge was refused."); process.exit(1)'
                    : `process.stdout.write(${stdout})`
                ])
              )
            )
          )
        : params.spawner.spawn(command)
    )
  )
