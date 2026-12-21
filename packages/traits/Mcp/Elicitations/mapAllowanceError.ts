import { Effect } from "effect"
import type { McpSchema } from "effect/ai"

import { AllowanceError, AllowanceErrorReason } from "../../Allowance/index.ts"

export const mapAllowanceError = Effect.mapError((cause: McpSchema.ElicitationDeclined) =>
  AllowanceError.make({ reason: AllowanceErrorReason.cases.PromptFailed.make({ cause }) })
)
