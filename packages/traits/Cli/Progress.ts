import { stripVTControlCharacters } from "node:util"

import * as Array from "effect/Array"
import * as CliOutput from "effect/cli/CliOutput"
import * as Clock from "effect/Clock"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import { pipe } from "effect/Function"
import * as String from "effect/String"

import { Agent, AgentLog } from "../Agent/index.ts"
import { type Check, CheckProgress } from "../Check/index.ts"
import * as Segment from "../Segmentation/Segment.ts"
import * as Format from "../util/Format.ts"
import { updateRows } from "../util/updateRows.ts"
import * as Display from "./Display.ts"
import * as FileChecks from "./FileChecks.ts"
import { Verbose } from "./Flags.ts"

const frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
const clear = "\r\u001B[2K"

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
  const time = pipe(ms / 1000, Math.floor, Format.elapsed)
  for (const label of [`Agent (${name}) running · `, "Agent · ", ""]) {
    const line = `${spinner} ${label}${time}`
    if (CliOutput.displayWidth(line) + 2 < columns) {
      return line
    }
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
    return yield* task.pipe(
      Effect.provideService(
        Display.clearProgress,
        Effect.sync(() => process.stderr.write(clear))
      )
    )
  }).pipe(
    Effect.scoped,
    Effect.onExit((exit) =>
      Effect.gen(function* () {
        const ms = yield* milliseconds
        process.stderr.write(clear)
        yield* Display.diagnostic(
          Display.styleStderr(
            "blue",
            `Agent (${name}) ${Exit.isSuccess(exit) ? "finished" : "stopped"} · ${pipe(ms / 1000, Math.floor, Format.elapsed)}`
          )
        )
      })
    )
  )
})

/** Mark the agent's own stderr lines so they read apart from Traits' messages. */
const agentLog = (line: string) => {
  const text = pipe(line, stripVTControlCharacters, String.trimEnd)
  return pipe(text, String.trim, String.isEmpty)
    ? Effect.void
    : Display.diagnostic(Display.styleStderr("dim", `│ ${text}`))
}

/** Background checks share the terminal, so only a foreground agent shows its stderr. */
const trackAgent = (mode: "background" | "inline" | "verbose") =>
  Effect.updateService(Agent, (agent) => ({
    ...agent,
    run: (request) => {
      const name = agent.displayName
      const task = agent.run(request)
      if (name === undefined) {
        return task
      }
      return track({ task, name, inline: mode === "inline" }).pipe(
        Effect.provideService(AgentLog, mode === "background" ? undefined : agentLog),
        Effect.tapErrorTag("AgentError", ({ reason }) =>
          mode === "background" && reason._tag === "NonZeroExit" && String.isNonEmpty(reason.diagnostics)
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

const maxChecks = 8

interface LiveRow {
  readonly row: FileChecks.Row
  readonly suspicion: boolean
}

/** Leave room for active checks even if earlier files have many suspicions. */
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
  const add = ({ segment, trait }: Check, suspicion: boolean) => {
    const path = segment.input.path
    const cost = files.has(path) ? 1 : 3
    if (height < cost || rows.length === maxChecks) {
      return
    }
    files.add(path)
    rows.push({ row: { path, location: Segment.location(segment), trait }, suspicion })
    if (!suspicion) {
      running++
    }
    height -= cost
  }
  // Reserve space for a live check and the latest suspicion, then give each file a turn.
  const first = active.values().next().value
  if (first !== undefined) {
    add(first, false)
  }
  if (recent[0] !== undefined) {
    add(recent[0], true)
  }
  const shown = new Set<Check>()
  for (const check of active) {
    if (height < 3 || rows.length === maxChecks) {
      break
    }
    if (files.has(check.segment.input.path)) {
      continue
    }
    add(check, false)
    shown.add(check)
  }
  if (recent[1] !== undefined) {
    add(recent[1], true)
  }
  for (const check of active) {
    if (height < 1 || rows.length === maxChecks) {
      break
    }
    if (check !== first && !shown.has(check)) {
      add(check, false)
    }
  }
  for (const check of Array.drop(recent, 2)) {
    add(check, true)
  }
  return { files: FileChecks.byFile(rows), hidden: active.size - running }
}

export const checkFrame = ({
  done,
  total,
  active,
  tick,
  columns,
  rows,
  recent
}: {
  readonly done: number
  readonly total: number
  readonly active: ReadonlySet<Check>
  readonly tick: number
  readonly columns: number
  readonly rows: number
  readonly recent: ReadonlyArray<Check>
}) => {
  const width = columns - 3
  const count = `${done}/${total}`
  if (width < count.length || rows < 1) {
    return ""
  }
  const { files, hidden } = visibleChecks({ active, recent, height: width < 6 ? 0 : rows - 1 })
  const header = `${count} trait checks${hidden > 0 ? ` · +${hidden} running` : ""}`
  const lines = [Display.styleStderr("magenta", header.length <= width ? header : count)]
  const spinner = Display.styleStderr("magenta", frames[tick % frames.length]!)
  for (const file of files) {
    lines.push("", Display.styleStderr("bold", Format.truncateMiddle(file.path, width)))
    const ranges = Array.map(file.rows, (entry) => FileChecks.range(entry.row))
    const size = Array.reduce(ranges, 0, (max, range) => Math.max(max, CliOutput.displayWidth(range)))
    const showRanges = width >= size + 12 && Array.some(file.rows, (entry) => entry.row.location !== undefined)
    Array.forEach(file.rows, (entry, index) => {
      const icon = entry.suspicion ? Display.styleStderr("red", "✗") : spinner
      const range = showRanges ? `${Display.styleStderr("dim", String.padEnd(ranges[index]!, size))}  ` : ""
      const trait = Format.truncateMiddle(
        FileChecks.displayPath(entry.row.trait),
        width - 5 - (showRanges ? size + 2 : 0)
      )
      lines.push(`  ${icon}  ${range}${trait}`)
    })
  }
  return Array.join(lines, "\n")
}

export const checks = Effect.fn("Progress.checks")(function* <A, E, R>(checks: Effect.Effect<A, E, R>) {
  const task = checks.pipe(trackAgent("background"))
  const display = yield* Display.stderr
  if (display.columns === undefined) {
    return yield* task
  }
  const active = new Set<Check>()
  let recent: Array<Check> = []
  let total = 0
  let done = 0
  let tick = 0
  let previous: ReadonlyArray<string> = []
  const render = (frame: string) => {
    const next = frame === "" ? [] : String.split(Display.indent({ display, text: frame }), "\n")
    const output = updateRows(previous, next)
    if (output !== "") {
      process.stderr.write(output)
    }
    previous = next
  }
  const reset = Effect.sync(() => render(""))
  const draw = () => {
    if (total === 0) {
      return
    }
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
          for (const check of checks) {
            active.add(check)
          }
        },
        finish: (checks, suspicions) => {
          if (Array.isReadonlyArrayNonEmpty(suspicions)) {
            recent = Array.take([...suspicions, ...recent], maxChecks)
          }
          for (const check of checks) {
            active.delete(check)
          }
          done += checks.length
        },
        skip: (count) => {
          done += count
        }
      })
    )
  }).pipe(Effect.scoped, Effect.ensuring(reset))
})
