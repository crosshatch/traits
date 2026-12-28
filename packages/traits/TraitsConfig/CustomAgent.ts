import { Effect, Schema as S } from "effect"

import { Checks } from "../schema/index.ts"
import { timeout } from "./CommonFields.ts"

/** An agent run through a custom command with its own arguments. */
export type CustomAgent = typeof CustomAgent.Type
export const CustomAgent = S.Struct({
  /** The agent executable or wrapper script to run from the project root. */
  command: S.String.check(Checks.isNonBlankPattern).annotateKey({
    description: "The agent executable or wrapper script to run from the project root."
  }),
  /** Shared arguments followed by the arguments for the requested permission. The prompt goes to standard input unless a standalone {prompt} argument takes its place. */
  args: S.Array(S.String)
    .annotateKey({
      description:
        "Shared arguments followed by the arguments for the requested permission. The prompt goes to standard input unless a standalone {prompt} argument takes its place."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Maximum duration of one agent invocation, e.g. "10 minutes". No timeout applies when omitted. */
  timeout,
  read: S.Array(S.String)
    .annotateKey({
      description:
        "Arguments for gathering context, confirming suspicions and proposing trait refinements without editing files. Only shared arguments apply when omitted."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  edit: S.Array(S.String)
    .annotateKey({
      description:
        "Arguments for fixing violations. An empty array uses only shared arguments. Omission disables editing."
    })
    .pipe(S.optionalKey)
}).annotate({
  description:
    "A non-interactive agent that accepts a task prompt and writes replies to standard output. Traits uses stdout for prelude findings, proposed refinements and dismissal extraction during suspicion review."
})
