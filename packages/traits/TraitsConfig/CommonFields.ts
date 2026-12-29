import { Schema as S } from "effect"

import { PositiveDurationFromString } from "../schema/index.ts"

/** The time limit of one agent invocation, shared by every agent form. */
export const timeout = PositiveDurationFromString.annotateKey({
  description: 'Maximum duration of one agent invocation, e.g. "10 minutes". No timeout applies when omitted.'
}).pipe(S.optionalKey)
