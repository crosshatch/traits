import * as Effect from "effect/Effect"

/** Import a module only when its default export is called, preserving that function's error and service types. */
export const lazyDefault =
  <Args, E, R>(load: () => Promise<{ readonly default: (args: Args) => Effect.Effect<void, E, R> }>) =>
  (args: Args) =>
    Effect.promise(load).pipe(Effect.flatMap((module) => module.default(args)))
