import { Duration, Effect, Schema as S } from "effect"

import { isNonBlankPattern } from "../schema/checks.ts"
import { AgentPreset } from "./AgentPresets.ts"

export type AgentPermission = typeof AgentPermission.Type
export const AgentPermission = S.Literals(["read", "edit"])

const CustomAgent = S.Struct({
  /** The agent executable or wrapper script to run from the project root. */
  command: S.String.check(isNonBlankPattern).annotateKey({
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
  timeout: S.DurationFromString.check(S.makeFilter(Duration.isPositive, { message: "Expected a positive duration." }))
    .annotateKey({
      description: 'Maximum duration of one agent invocation, e.g. "10 minutes". No timeout applies when omitted.'
    })
    .pipe(S.optionalKey),
  read: S.Array(S.String)
    .annotateKey({
      description:
        "Arguments for gathering context, confirming violations and proposing trait refinements without editing files. Only shared arguments apply when omitted."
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
    "A non-interactive agent that accepts a task prompt and writes replies to standard output. Traits uses stdout for prelude findings, proposed refinements and dismissal extraction during violation review."
})

export type AgentConfig = typeof AgentConfig.Type
export const AgentConfig = S.Union([AgentPreset, CustomAgent])
