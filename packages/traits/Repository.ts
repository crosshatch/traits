import { Context, Effect, Layer, Path } from "effect"

/** The Git repository the traits are kept in. */
export class Repository extends Context.Service<
  Repository,
  {
    /** The absolute path of the repository's root. */
    readonly root: string
  }
>()("traits/Repository") {}

/** The repository rooted at a path. */
export const layer = (root: string) => Layer.succeed(Repository, { root })

/** The repository rooted at the current directory. */
export const layerCwd = Effect.gen(function* () {
  const path = yield* Path.Path
  return {
    root: path.resolve(".")
  }
}).pipe(Layer.effect(Repository))
