import { styleText } from "node:util"

import { Config, Console, Context, Effect, Option, String } from "effect"
import { TerminalCapabilities } from "effect/cli"

import * as Preflight from "../Preflight/index.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import * as TruthyConfig from "../util/TruthyConfig.ts"

export interface Display {
  readonly columns: number | undefined
  readonly color: boolean
}

const plain: Display = { columns: undefined, color: false }

export const stdout = Effect.gen(function* () {
  const { canColor, canAnimate } = yield* TerminalCapabilities.TerminalCapabilities
  if (!canAnimate || process.stdout.columns === undefined) return plain
  const ci = yield* TruthyConfig.make("CI")
  if (ci) return plain
  return { columns: process.stdout.columns, color: canColor }
}).pipe(Effect.orElseSucceed(() => plain))

export const style = ({
  display,
  color,
  text
}: {
  readonly display: Display
  readonly color: Parameters<typeof styleText>[0]
  readonly text: string
}) => (display.color ? styleText(color, text, { validateStream: false }) : text)

/** stderr may still be a terminal when the report is redirected, or vice versa. */
export const styleStderr = (color: Parameters<typeof styleText>[0], text: string) =>
  styleText(color, text, { stream: process.stderr })

const margin = "  "

/** Keep blank lines empty and leave redirected text flush left. */
export const indent = ({
  display,
  text,
  nested = false
}: {
  readonly display: Display
  readonly text: string
  readonly nested?: boolean
}): string =>
  display.columns === undefined ? text : String.replace(text, /^(?=.)/gmu, nested ? String.repeat(margin, 2) : margin)

const format = ({
  display,
  text,
  endSection
}: {
  readonly display: Display
  readonly text: string
  readonly endSection: boolean
}) => {
  const block = indent({ display, text })
  return endSection && display.columns !== undefined ? `${block}\n` : block
}

export const log = (text: string, endSection = false) =>
  Effect.flatMap(stdout, (display) => Console.log(format({ display, text, endSection })))

export const stderr = Effect.gen(function* () {
  if (!process.stderr.isTTY) return plain
  const ci = yield* TruthyConfig.make("CI")
  const term = yield* Config.String("TERM").pipe(Config.withDefault(""))
  return ci || term === "dumb" ? plain : { columns: process.stderr.columns, color: false }
}).pipe(Effect.orElseSucceed(() => plain))

/** Separate foreground agent output from the next step, including when the agent streams stderr. */
export const endSection = Effect.flatMap(stderr, (display) =>
  display.columns === undefined ? Effect.void : Console.error("")
)

export const clearProgress = Context.Reference("traits/Cli/clearProgress", { defaultValue: () => Effect.void })

export const diagnostic = Effect.fnUntraced(function* (text: string, endSection?: boolean) {
  const display = yield* stderr
  const clear = yield* clearProgress
  yield* clear
  yield* Console.error(format({ display, text, endSection: endSection ?? false }))
})

export const updateWarning = Effect.gen(function* () {
  const notice = yield* UpdateNotice.UpdateNotice
  if (Option.isSome(notice)) {
    const prefix = styleStderr("yellowBright", "Warning:")
    yield* diagnostic(`${prefix} ${notice.value}`, true)
  }
})

/** The warnings of the setup check that let the command run. */
export const setupWarnings = Effect.gen(function* () {
  const warnings = yield* Preflight.Warnings
  const prefix = styleStderr("yellowBright", "Warning:")
  for (const warning of warnings) yield* diagnostic(`${prefix} ${Preflight.describe(warning)}`)
})
