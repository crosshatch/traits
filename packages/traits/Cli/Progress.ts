import { Array, Clock, Effect, Exit, String } from "effect"
import { CliOutput } from "effect/cli"

import { type Check, CheckProgress } from "../Evaluation/CheckProgress.ts"
import * as Segment from "../Segmentation/Segment.ts"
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

const label = ({ trait, segment }: Check) => {
  const location = Segment.location(segment)
  const suffix =
    location === undefined
      ? ""
      : `:${location.start.line}:${location.start.column}-${location.end.line}:${location.end.column}`
  return String.replace(`${trait} · ${segment.input.path}${suffix}`, /\p{Cc}/gu, " ")
}

const fit = (text: string, width: number) => {
  if (CliOutput.displayWidth(text) <= width) return text
  const chars = Array.fromIterable(text)
  let head = ""
  let tail = ""
  let remaining = width - 1
  for (const char of chars) {
    const size = CliOutput.displayWidth(char)
    if (remaining - size < width / 2) break
    head += char
    remaining -= size
  }
  for (const char of Array.reverse(chars)) {
    remaining -= CliOutput.displayWidth(char)
    if (remaining < 0) break
    tail = char + tail
  }
  return `${head}…${tail}`
}

export const checkFrame = (
  done: number,
  total: number,
  active: ReadonlySet<Check>,
  tick: number,
  columns: number,
  rows: number
) => {
  const width = columns - 3
  const count = `${done}/${total}`
  if (width < count.length || rows < 1) return ""
  const limit = Math.min(8, rows - 1)
  const more = active.size > limit ? ` · +${active.size - limit} more` : ""
  const header = `${count} trait checks${more}`
  const lines = [header.length <= width ? header : count]
  const spinner = frames[tick % frames.length]
  for (const check of active) {
    if (lines.length > limit || width < 4) break
    lines.push(`${spinner} ${fit(label(check), width - 2)}`)
  }
  return Array.join(lines, "\n")
}

export const checks = <A, E, R>(task: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const display = yield* Display.stderr
    if (display.columns === undefined) return yield* task
    const active = new Set<Check>()
    let total = 0
    let done = 0
    let tick = 0
    let height = 0
    const erase = () => {
      const reset = height === 0 ? "" : clear + String.repeat(`\u001B[1A${clear}`, height - 1)
      height = 0
      return reset
    }
    const reset = Effect.sync(() => {
      if (height > 0) process.stderr.write(erase())
    })
    const draw = () => {
      if (total === 0) return
      const frame = checkFrame(done, total, active, tick++, process.stderr.columns, process.stderr.rows)
      const resetLines = erase()
      height = frame === "" ? 0 : String.split(frame, "\n").length
      process.stderr.write(resetLines + Display.indent(display, Display.styleStderr("magenta", frame)))
    }
    return yield* Effect.gen(function* () {
      yield* Effect.sleep("100 millis").pipe(Effect.andThen(Effect.sync(draw)), Effect.forever, Effect.forkScoped)
      return yield* task.pipe(
        Effect.provideService(Display.clearProgress, reset),
        Effect.provideService(CheckProgress, {
          planned: (count) => {
            total = count
          },
          start: (checks) => {
            const first = active.size === 0
            for (const check of checks) active.add(check)
            if (first) draw()
          },
          finish: (checks) => {
            for (const check of checks) active.delete(check)
            done += checks.length
          },
          skip: (count) => {
            done += count
          }
        }),
        Effect.tap(() => Effect.sync(draw))
      )
    }).pipe(Effect.scoped, Effect.ensuring(reset))
  })
