import { Config, Effect, Layer } from "effect"
import { CliError, CliOutput } from "effect/cli"

import { TraitIntegrityError } from "../Integrity/TraitIntegrityError.ts"

const escape = (text: string) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")

const messages = (error: CliError.CliError): ReadonlyArray<string> =>
  error._tag === "UserError" && error.cause instanceof TraitIntegrityError ? error.cause.problems : [error.message]

const annotations = (errors: ReadonlyArray<CliError.CliError>) =>
  errors.flatMap(messages).map((message) => `::error title=traits::${escape(message)}`)

const annotating = (base: CliOutput.Formatter): CliOutput.Formatter => ({
  ...base,
  formatError: (error) => [base.formatError(error), ...annotations([error])].join("\n"),
  formatErrors: (errors) => [base.formatErrors(errors), ...annotations(errors)].join("\n")
})

/** Emits GitHub Actions error annotations alongside the usual CLI error output, when running there. */
export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const inGitHubActions = yield* Config.Boolean("GITHUB_ACTIONS").pipe(Config.withDefault(false))
    const base = CliOutput.defaultFormatter()
    return CliOutput.layer(inGitHubActions ? annotating(base) : base)
  })
)
