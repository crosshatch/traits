import { Duration, Effect, Schema as S } from "effect"

import { isNonBlankPattern } from "../schema/checks.ts"

export type AgentPreset = typeof AgentPreset.Type
export const AgentPreset = S.Literals(["opencode", "claude", "codex", "grok", "copilot"])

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
  /** Maximum duration of one agent invocation, e.g. "10 minutes". Omit for no timeout. */
  timeout: S.DurationFromString.check(S.makeFilter(Duration.isPositive, { message: "Expected a positive duration." }))
    .annotateKey({ description: 'Maximum duration of one agent invocation, e.g. "10 minutes". Omit for no timeout.' })
    .pipe(S.optionalKey),
  read: S.Array(S.String)
    .annotateKey({
      description:
        "Arguments for gathering context, confirming violations and proposing trait refinements without editing files. Omit to use only the shared arguments."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  edit: S.Array(S.String)
    .annotateKey({
      description: "Arguments for fixing violations. Use [] if the shared arguments suffice. Omit to disable editing."
    })
    .pipe(S.optionalKey)
}).annotate({
  description:
    "A non-interactive agent that accepts a task prompt and writes replies to standard output. Traits uses stdout for prelude findings, proposed refinements and dismissal extraction during violation review."
})

export type AgentConfig = typeof AgentConfig.Type
export const AgentConfig = S.Union([AgentPreset, CustomAgent])

export const agentPresets: Record<AgentPreset, typeof CustomAgent.Type> = {
  opencode: {
    command: "opencode",
    args: ["run"],
    read: ["--agent", "plan"],
    edit: ["--agent", "build"]
  },
  claude: {
    command: "claude",
    args: ["--print", "--disallowedTools", "mcp__*"],
    read: ["--tools", "Read,Glob,Grep"],
    edit: ["--tools", "Read,Glob,Grep,Edit,Write", "--permission-mode", "acceptEdits"]
  },
  codex: {
    command: "codex",
    args: ["exec"],
    read: ["--sandbox", "read-only", "-"],
    edit: ["--sandbox", "workspace-write", "-"]
  },
  grok: {
    command: "grok",
    args: ["--single", "--deny", "mcp__*"],
    read: ["--tools", "Read,Glob,Grep"],
    edit: ["--tools", "Read,Glob,Grep,Edit,Write", "--permission-mode", "acceptEdits"]
  },
  copilot: {
    command: "copilot",
    args: ["--no-ask-user", "--disable-builtin-mcps"],
    read: ["--silent", "--deny-tool=write"],
    edit: ["--allow-tool=write"]
  }
}
