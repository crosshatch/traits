import { Array, Config, Effect, flow, Layer, String } from "effect"
import { type CliError, CliOutput } from "effect/cli"

const escape = flow(String.replaceAll("%", "%25"), String.replaceAll("\r", "%0D"), String.replaceAll("\n", "%0A"))

const annotations = (errors: ReadonlyArray<CliError.CliError>) =>
  Array.map(errors, (error) => `::error title=traits::${escape(error.message)}`)

/** Emits GitHub Actions error annotations alongside the usual CLI error output, when running there. */
export const layer = Effect.gen(function* () {
  const inGitHubActions = yield* Config.Boolean("GITHUB_ACTIONS").pipe(Config.withDefault(false))
  const base = CliOutput.defaultFormatter()
  return CliOutput.layer(
    inGitHubActions
      ? {
          ...base,
          formatError: (error) => Array.join([base.formatError(error), ...annotations([error])], "\n"),
          formatErrors: (errors) => Array.join([base.formatErrors(errors), ...annotations(errors)], "\n")
        }
      : base
  )
}).pipe(Layer.unwrap)
