import * as Array from "effect/Array"
import * as Config from "effect/Config"
import * as Option from "effect/Option"
import * as String from "effect/String"

/** Whether the environment variable is set to anything other than an empty string, 0 or false, whatever its case. */
export const make = (name: string) =>
  Config.String(name).pipe(
    Config.option,
    Config.map(Option.exists((value) => !Array.contains(["", "0", "false"], String.toLowerCase(value))))
  )
