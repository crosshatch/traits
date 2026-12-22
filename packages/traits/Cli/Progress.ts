import { Array, Clock, Effect, Exit, String } from "effect"
import { CliOutput } from "effect/cli"

import { Agent, AgentStderr } from "../Agent/index.ts"
import { type Check, CheckProgress } from "../Evaluation/CheckProgress.ts"
import * as Segment from "../Segmentation/Segment.ts"
import * as Display from "./Display.ts"
import * as FileChecks from "./FileChecks.ts"
import { Verbose } from "./Flags.ts"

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
export const frame = ({
  name,
  ms,
  columns
}: {
  readonly name: string
  readonly ms: number
  readonly columns: number
}) => {
  const spinner = frames[Math.floor(ms / 100) % frames.length]
  const time = elapsed(Math.floor(ms / 1000))
  for (const label of [`Agent (${name}) running · `, "Agent · ", ""]) {
    const line = `${spinner} ${label}${time}`
    if (CliOutput.displayWidth(line) + 2 < columns) return line
  }
  return ""
}

/** Only foreground agents with captured stderr own the terminal line. */
const track = Effect.fn("Progress.track")(function* <A, E, R>({
  task,
  name,
  inline
}: {
  readonly task: Effect.Effect<A, E, R>
  readonly name: string
  readonly inline: boolean
}) {
  const display = yield* Display.stderr
  if (!inline || display.columns === undefined) {
    yield* Display.diagnostic(Display.styleStderr("magenta", `Agent (${name}) started`))
    return yield* task.pipe(Effect.ensuring(Display.diagnostic(Display.styleStderr("blue", "Agent finished"))))
  }
  const start = yield* Clock.currentTimeNanos
  const milliseconds = Clock.currentTimeNanos.pipe(Effect.map((now) => Number((now - start) / 1_000_000n)))
  const draw = Effect.map(milliseconds, (ms) => {
    const line = frame({ name, ms, columns: process.stderr.columns })
    process.stderr.write(`${clear}${Display.indent({ display, text: Display.styleStderr("magenta", line) })}`)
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

/** Background checks share the terminal and always capture stderr. */
const trackAgent = (mode: "background" | "inline" | "verbose") =>
  Effect.updateService(Agent, (agent) => ({
    ...agent,
    run: (request) => {
      const name = agent.displayName(request.permission)
      const task = agent.run(request)
      if (name === undefined) return task
      return track({ task, name, inline: mode === "inline" }).pipe(
        Effect.provideService(AgentStderr, mode === "verbose" ? "inherit" : "pipe"),
        Effect.tapErrorTag("AgentError", ({ reason }) =>
          reason._tag === "NonZeroExit" && reason.diagnostics.length > 0
            ? Display.diagnostic(reason.diagnostics)
            : Effect.void
        )
      )
    }
  }))

export const withAgentProgress = Effect.fnUntraced(function* <A, E, R>(task: Effect.Effect<A, E, R>) {
  const verbose = yield* Verbose
  return yield* task.pipe(trackAgent(verbose ? "verbose" : "inline"))
})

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

const maxChecks = 8

interface LiveRow {
  readonly row: FileChecks.Row
  readonly violation: boolean
}

/** Leave room for active checks even if earlier files have many violations. */
const visibleChecks = ({
  active,
  recent,
  height: available
}: {
  readonly active: ReadonlySet<Check>
  readonly recent: ReadonlyArray<Check>
  readonly height: number
}) => {
  let height = available
  const rows: Array<LiveRow> = []
  const files = new Set<string>()
  let running = 0
  const add = ({ segment, trait }: Check, violation: boolean) => {
    const path = segment.input.path
    const cost = files.has(path) ? 1 : 3
    if (height < cost || rows.length === maxChecks) return
    files.add(path)
    rows.push({ row: { path, location: Segment.location(segment), trait }, violation })
    if (!violation) running++
    height -= cost
  }
  // Reserve space for a live check and the latest violation, then give each file a turn.
  const first = active.values().next().value
  if (first !== undefined) add(first, false)
  if (recent[0] !== undefined) add(recent[0], true)
  const shown = new Set<Check>()
  for (const check of active) {
    if (height < 3 || rows.length === maxChecks) break
    if (files.has(check.segment.input.path)) continue
    add(check, false)
    shown.add(check)
  }
  if (recent[1] !== undefined) add(recent[1], true)
  for (const check of active) {
    if (height < 1 || rows.length === maxChecks) break
    if (check !== first && !shown.has(check)) add(check, false)
  }
  for (const check of Array.drop(recent, 2)) add(check, true)
  return { files: FileChecks.byFile(rows), hidden: active.size - running }
}

export const checkFrame = ({
  done,
  total,
  active,
  tick,
  columns,
  rows,
  recent = []
}: {
  readonly done: number
  readonly total: number
  readonly active: ReadonlySet<Check>
  readonly tick: number
  readonly columns: number
  readonly rows: number
  readonly recent?: ReadonlyArray<Check>
}) => {
  const width = columns - 3
  const count = `${done}/${total}`
  if (width < count.length || rows < 1) return ""
  const { files, hidden } = visibleChecks({ active, recent, height: width < 6 ? 0 : rows - 1 })
  const more = hidden > 0 ? ` · +${hidden} running` : ""
  const header = `${count} trait checks${more}`
  const lines = [Display.styleStderr("magenta", header.length <= width ? header : count)]
  const spinner = Display.styleStderr("magenta", frames[tick % frames.length]!)
  for (const file of files) {
    lines.push("", Display.styleStderr("bold", fit(file.path, width)))
    const ranges = Array.map(file.rows, ({ row }) => FileChecks.range(row))
    const size = Array.reduce(ranges, 0, (max, range) => Math.max(max, CliOutput.displayWidth(range)))
    const showRanges = width >= size + 12 && Array.some(file.rows, ({ row }) => row.location !== undefined)
    Array.forEach(file.rows, ({ row, violation }, index) => {
      const icon = violation ? Display.styleStderr("red", "✗") : spinner
      const range = showRanges ? `${Display.styleStderr("dim", String.padEnd(ranges[index]!, size))}  ` : ""
      const trait = fit(FileChecks.displayPath(row.trait), width - 5 - (showRanges ? size + 2 : 0))
      lines.push(`  ${icon}  ${range}${trait}`)
    })
  }
  return Array.join(lines, "\n")
}

const up = (rows: number) => (rows > 0 ? `\u001B[${rows}A` : "")

/** The cursor starts and ends on the last row. Overwrite before clearing any stale suffix. */
export const updateRows = (previous: ReadonlyArray<string>, next: ReadonlyArray<string>) => {
  let first = 0
  while (first < previous.length && previous[first] === next[first]) first++
  const height = Math.max(previous.length, next.length)
  if (first === height) return ""

  const cursor = Math.max(0, previous.length - 1)
  let output = up(cursor - first)
  for (let i = first; i < height; i++) {
    output += i === first && first <= cursor ? "\r" : "\r\n"
    if (previous[i] !== next[i]) output += `${next[i] ?? ""}\u001B[K`
  }
  return output + up(height - Math.max(1, next.length))
}

export const checks = Effect.fn("Progress.checks")(function* <A, E, R>(checks: Effect.Effect<A, E, R>) {
  const task = checks.pipe(trackAgent("background"))
  const display = yield* Display.stderr
  if (display.columns === undefined) return yield* task
  const active = new Set<Check>()
  let recent: Array<Check> = []
  let total = 0
  let done = 0
  let tick = 0
  let previous: ReadonlyArray<string> = []
  const render = (frame: string) => {
    const next = frame === "" ? [] : String.split(Display.indent({ display, text: frame }), "\n")
    const output = updateRows(previous, next)
    if (output !== "") process.stderr.write(output)
    previous = next
  }
  const reset = Effect.sync(() => render(""))
  const draw = () => {
    if (total === 0) return
    render(
      checkFrame({
        done,
        total,
        active,
        tick: tick++,
        columns: process.stderr.columns,
        rows: process.stderr.rows,
        recent
      })
    )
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
          for (const check of checks) active.add(check)
        },
        finish: (checks, violations) => {
          if (violations.length > 0) recent = Array.take([...violations, ...recent], maxChecks)
          for (const check of checks) active.delete(check)
          done += checks.length
        },
        skip: (count) => {
          done += count
        }
      })
    )
  }).pipe(Effect.scoped, Effect.ensuring(reset))
})
