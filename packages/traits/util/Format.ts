import * as Array from "effect/Array"
import * as CliOutput from "effect/cli/CliOutput"
import * as String from "effect/String"

export const count = (n: number) => n.toLocaleString("en-US")

export const pluralize = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? "" : "s"}`

/** Formats a size in whole kibibytes, rounded up. */
export const kibibytes = (bytes: number) => `${count(Math.ceil(bytes / 1024))} KiB`

/** Formats whole seconds as 59s, 1m 01s or 1h 02m 03s. */
export const elapsed = (seconds: number) => {
  if (seconds < 60) {
    return `${seconds}s`
  }
  const minutes = Math.floor(seconds / 60)
  const rest = String.padStart(`${seconds % 60}`, 2, "0")
  if (minutes < 60) {
    return `${minutes}m ${rest}s`
  }
  return `${Math.floor(minutes / 60)}h ${String.padStart(`${minutes % 60}`, 2, "0")}m ${rest}s`
}

/** Shortens text to the display width by replacing its middle with an ellipsis. */
export const truncateMiddle = (text: string, width: number) => {
  if (CliOutput.displayWidth(text) <= width) {
    return text
  }
  const chars = Array.fromIterable(text)
  let head = ""
  let tail = ""
  let remaining = width - 1
  for (const char of chars) {
    const size = CliOutput.displayWidth(char)
    if (remaining - size < width / 2) {
      break
    }
    head += char
    remaining -= size
  }
  for (const char of Array.reverse(chars)) {
    remaining -= CliOutput.displayWidth(char)
    if (remaining < 0) {
      break
    }
    tail = char + tail
  }
  return `${head}…${tail}`
}
