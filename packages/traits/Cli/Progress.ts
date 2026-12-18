import { Clock, Effect, Exit, String } from "effect"
import { CliOutput } from "effect/cli"

import * as Display from "./Display.ts"

const frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
const clear = "\r\u001B[2K"

export const elapsed = (seconds: number) => {
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = String.padStart(`${seconds % 60}`, 2, "0")
  if (minutes < 60) return `${minutes}m ${rest}s`
  return `${Math.floor(minutes / 60)}h ${String.padStart(`${minutes % 60}`, 2, "0")}m ${rest}s`
}

/** Keep the timer visible even when the executable name would wrap the line. */
export const frame = (name: string, ms: number, columns: number) => {
  const spinner = frames[Math.floor(ms / 100) % frames.length]
  const time = elapsed(Math.floor(ms / 1000))
  for (const label of [`Agent (${name}) running · `, "Agent · ", ""]) {
    const line = `${spinner} ${label}${time}`
    if (CliOutput.displayWidth(line) + 2 < columns) return line
  }
  return ""
}

/** Only foreground agents with captured stderr own the terminal line. */
export const track = <A, E, R>(task: Effect.Effect<A, E, R>, name: string, inline: boolean) =>
  Effect.gen(function* () {
    const display = yield* Display.stderr
    if (!inline || display.columns === undefined) {
      yield* Display.diagnostic(Display.styleStderr("magenta", `Agent (${name}) started`))
      return yield* task.pipe(Effect.ensuring(Display.diagnostic(Display.styleStderr("blue", "Agent finished"))))
    }
    const start = yield* Clock.currentTimeNanos
    const milliseconds = Clock.currentTimeNanos.pipe(Effect.map((now) => Number((now - start) / 1_000_000n)))
    const draw = Effect.map(milliseconds, (ms) => {
      const line = frame(name, ms, process.stderr.columns)
      process.stderr.write(`${clear}${Display.indent(display, Display.styleStderr("magenta", line))}`)
    })
    return yield* Effect.gen(function* () {
      yield* draw
      yield* Effect.sleep("100 millis").pipe(Effect.andThen(draw), Effect.forever, Effect.forkScoped)
      return yield* task
    }).pipe(
      Effect.scoped,
      Effect.onExit((exit) =>
        Effect.gen(function* () {
          const ms = yield* milliseconds
          const status = Exit.isSuccess(exit) ? "finished" : "stopped"
          const line = `Agent (${name}) ${status} · ${elapsed(Math.floor(ms / 1000))}`
          process.stderr.write(clear)
          yield* Display.diagnostic(Display.styleStderr("blue", line))
        })
      )
    )
  })
