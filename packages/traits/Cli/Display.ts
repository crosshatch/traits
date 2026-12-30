import { styleText } from "node:util"

import * as TerminalCapabilities from "effect/cli/TerminalCapabilities"
import * as Config from "effect/Config"
import * as Console from "effect/Console"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as String from "effect/String"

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
  if (!canAnimate || process.stdout.columns === undefined) {
    return plain
  }
  const ci = yield* TruthyConfig.make("CI")
  if (ci) {
    return plain
  }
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

/** Keep blank lines empty and leave redirected text flush left. */
export const indent = ({ display, text }: { readonly display: Display; readonly text: string }): string =>
  display.columns === undefined ? text : String.replace(text, /^(?=.)/gmu, "  ")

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
  if (!process.stderr.isTTY) {
    return plain
  }
  const ci = yield* TruthyConfig.make("CI")
  return yield* Config.String("TERM").pipe(
    Config.withDefault(""),
    Config.map((term) => (ci || term === "dumb" ? plain : { columns: process.stderr.columns, color: false }))
  )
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

/** A diagnostic that the command goes on after. */
export const warning = (text: string, endSection?: boolean) =>
  diagnostic(`${styleStderr("yellowBright", "Warning:")} ${text}`, endSection)

export const updateWarning = Effect.gen(function* () {
  const notice = yield* UpdateNotice.UpdateNotice.pipe(Effect.map(Option.getOrUndefined))
  if (notice !== undefined) {
    yield* warning(notice, true)
  }
})

/** The warnings of the setup check that let the command run. */
export const setupWarnings = Effect.gen(function* () {
  const warnings = yield* Preflight.Warnings
  for (const issue of warnings) {
    yield* warning(Preflight.describe(issue))
  }
})
