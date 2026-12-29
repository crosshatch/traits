import { Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { ModelProvider } from "../Provider/index.ts"

export const AllowanceErrorReason = S.TaggedUnion({
  NotSet: {},
  Exhausted: {},
  /** The decision model's provider reports no prices, so the finite limit cannot cap its spending. */
  Uncapped: { provider: ModelProvider }
})

export class AllowanceError extends S.TaggedError<AllowanceError, { readonly brand: unique symbol }>()(
  "AllowanceError",
  {
    reason: AllowanceErrorReason
  }
) {
  override get [Runtime.errorExitCode]() {
    return this.reason._tag === "Exhausted" ? 2 : 3
  }

  override get message() {
    return AllowanceErrorReason.match(this.reason, {
      NotSet: () =>
        "No decision model allowance is set for this checkout. Pass --allowance with a weekly USD amount, such as --allowance 2.50. An agent asks the user for the weekly amount, never chooses one, and calls setAllowance with it, or with 0 if they decline.",
      Exhausted: () =>
        "The decision model allowance was exhausted. Tell the user. It frees up as spending from the last seven days ages out, or they can name a higher weekly amount for setAllowance or traits allowance set --usd.",
      Uncapped: (uncapped) =>
        `The ${uncapped.provider} provider reports no request prices, so a USD limit cannot cap its spending. Ask the user whether to continue without a limit. If they agree, set the weekly limit to -1 with setAllowance or traits allowance set --usd -1. Otherwise set models.decision in traits.json to an openrouter model, whose prices are reported.`
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
