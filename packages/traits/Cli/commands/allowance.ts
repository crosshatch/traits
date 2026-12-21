import { Command } from "effect/cli"

import * as AllowanceStore from "../../AllowanceStore/index.ts"
import { clearUnpriced } from "./allowance/clearUnpriced.ts"
import { set } from "./allowance/set.ts"
import { status } from "./allowance/status.ts"

export const allowance = Command.make("allowance").pipe(
  Command.withShortDescription("Show or set the weekly decision model allowance of this checkout."),
  Command.withSubcommands([status, set, clearUnpriced]),
  Command.provide(AllowanceStore.layer)
)
