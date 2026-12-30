import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import { Checks } from "../schema/index.ts"
import { timeout } from "./CommonFields.ts"

/** An agent run through a custom command with its own arguments. */
export type CustomAgent = typeof CustomAgent.Type
export const CustomAgent = S.Struct({
  /** The agent executable or wrapper script to run from the project root. */
  command: S.String.check(Checks.isNonBlankPattern).annotateKey({
    description: "The agent executable or wrapper script to run from the project root."
  }),
  /** Arguments for the command, which should keep the agent from editing files. The prompt goes to standard input unless a standalone {prompt} argument takes its place. */
  args: S.Array(S.String)
    .annotateKey({
      description:
        "Arguments for the command, which should keep the agent from editing files. The prompt goes to standard input unless a standalone {prompt} argument takes its place."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Maximum duration of one agent invocation, e.g. "10 minutes". No timeout applies when omitted. */
  timeout
}).annotate({
  description:
    "A non-interactive agent that accepts a task prompt and writes replies to standard output. Traits uses stdout for prelude findings and for dismissal extraction during suspicion review, and neither needs the agent to edit files."
})
