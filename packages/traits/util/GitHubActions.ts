import { Array, Config, Effect, flow, Layer, pipe, Schema as S, String } from "effect"
import { type CliError, CliOutput } from "effect/cli"

import { TraitIntegrityError } from "../Integrity/TraitIntegrityError.ts"

const escape = flow(String.replaceAll("%", "%25"), String.replaceAll("\r", "%0D"), String.replaceAll("\n", "%0A"))

const isTraitIntegrityError = S.is(TraitIntegrityError)

const messages = (error: CliError.CliError): ReadonlyArray<string> =>
  error._tag === "UserError" && isTraitIntegrityError(error.cause) ? error.cause.problems : [error.message]

const annotations = (errors: ReadonlyArray<CliError.CliError>) =>
  pipe(
    errors,
    Array.flatMap(messages),
    Array.map((message) => `::error title=traits::${escape(message)}`)
  )

const annotating = (base: CliOutput.Formatter): CliOutput.Formatter => ({
  ...base,
  formatError: (error) => Array.join([base.formatError(error), ...annotations([error])], "\n"),
  formatErrors: (errors) => Array.join([base.formatErrors(errors), ...annotations(errors)], "\n")
})

/** Emits GitHub Actions error annotations alongside the usual CLI error output, when running there. */
export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const inGitHubActions = yield* Config.Boolean("GITHUB_ACTIONS").pipe(Config.withDefault(false))
    const base = CliOutput.defaultFormatter()
    return CliOutput.layer(inGitHubActions ? annotating(base) : base)
  })
)
