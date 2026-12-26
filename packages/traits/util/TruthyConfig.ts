import { Array, Config, Option, String } from "effect"

/** Whether the environment variable is set to anything other than an empty string, 0 or false, whatever its case. */
export const make = (name: string) =>
  Config.String(name).pipe(
    Config.option,
    Config.map(Option.exists((value) => !Array.contains(["", "0", "false"], String.toLowerCase(value))))
  )
