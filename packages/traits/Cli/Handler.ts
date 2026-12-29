import { Effect } from "effect"

/** Import the handler only when the command runs, preserving its error and service types. */
export const lazy =
  <Args, E, R>(load: () => Promise<{ readonly default: (args: Args) => Effect.Effect<void, E, R> }>) =>
  (args: Args) =>
    Effect.promise(load).pipe(Effect.flatMap((module) => module.default(args)))
