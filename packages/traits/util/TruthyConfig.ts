import { Array, Config, Option, String } from "effect"

/**
 * Whether the environment variable is set to anything other than an empty string, 0 or false, whatever its case.
 * More lenient than `Config.Boolean`, which fails on a value it does not know, such as the name a CI provider gives
 * CI.
 */
export const make = (name: string) =>
  Config.String(name).pipe(
    Config.option,
    Config.map(Option.exists((value) => !Array.contains(["", "0", "false"], String.toLowerCase(value))))
  )
