import { Schema as S } from "effect"

import { UnpricedPolicy } from "../../Allowance/index.ts"
import * as Elicitation from "../Elicitation.ts"
import { mapAllowanceError } from "./mapAllowanceError.ts"

export const request = (current: UnpricedPolicy, pending: number) =>
  Elicitation.make({
    message: `How should Traits handle missing prices across all worktrees? Current policy: ${current}. Block stops further requests under a finite allowance until missing prices expire or are acknowledged. Warn continues with only known charges counted. ${pending > 0 ? `Clear acknowledges only the missing prices shown here (${pending}), keeping the policy and usage history unchanged. ` : ""}Actual spending may exceed the limit. This leaves the USD limit and pause state unchanged.`,
    schema: S.Struct({
      unpriced: (pending > 0 ? S.Literals([...UnpricedPolicy.literals, "clear"]) : UnpricedPolicy).annotate({
        title: "Missing prices"
      })
    }),
    instructions: `Offer Block, Warn, ${pending > 0 ? "Clear once, " : ""}and Cancel. Wait for explicit consent. Submit setAllowance with answer: { requestId, value } using block, warn, ${pending > 0 ? "clear, " : ""}or cancel. Do not infer consent from a request to resume.`
  }).pipe(mapAllowanceError)
