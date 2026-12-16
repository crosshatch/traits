import { Duration, Effect, Schema as S } from "effect"

import { isNonBlankPattern } from "../schema/checks.ts"

export type AgentConfig = typeof AgentConfig.Type
export const AgentConfig = S.Struct({
  /** The agent executable or wrapper script to run from the project root. */
  command: S.String.check(isNonBlankPattern).annotateKey({
    description: "The agent executable or wrapper script to run from the project root."
  }),
  /** Arguments for non-interactive execution, including any tool permissions. The prompt goes to standard input unless a standalone {prompt} argument takes its place. */
  args: S.Array(S.String)
    .annotateKey({
      description:
        "Arguments for non-interactive execution, including any tool permissions. The prompt goes to standard input unless a standalone {prompt} argument takes its place."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Maximum duration of one agent invocation, e.g. "10 minutes". Omit for no timeout. */
  timeout: S.DurationFromString.check(S.makeFilter(Duration.isPositive, { message: "Expected a positive duration." }))
    .annotateKey({ description: 'Maximum duration of one agent invocation, e.g. "10 minutes". Omit for no timeout.' })
    .pipe(S.optionalKey)
}).annotate({
  description: "A non-interactive agent that accepts a task prompt and writes its reply to standard output."
})
