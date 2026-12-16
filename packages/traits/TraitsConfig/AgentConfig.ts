import { Duration, Effect, Schema as S } from "effect"

import { isNonBlankPattern } from "../schema/checks.ts"

export type AgentPreset = typeof AgentPreset.Type
export const AgentPreset = S.Literals(["opencode", "claude", "codex"])

export type AgentPermission = "read" | "edit"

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
      description: "Arguments for gathering context without editing files. Omit to use only the shared arguments."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  edit: S.Array(S.String)
    .annotateKey({
      description: "Arguments for fixing violations. Use [] if the shared arguments suffice. Omit to disable editing."
    })
    .pipe(S.optionalKey)
}).annotate({
  description: "A non-interactive agent that accepts a task prompt and writes its reply to standard output."
})

export type AgentCommand = Omit<typeof CustomAgent.Type, "read" | "edit">

export type AgentConfig = typeof AgentConfig.Type
export const AgentConfig = S.Union([AgentPreset, CustomAgent])

const presets: Record<AgentPreset, typeof CustomAgent.Type> = {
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
  }
}

export class AgentEditUnsupported extends S.TaggedError<AgentEditUnsupported>()("AgentEditUnsupported", {
  command: S.String
}) {
  override get message() {
    return `Agent "${this.command}" does not support --fix. Configure its edit arguments to enable editing.`
  }
}

export const resolve = Effect.fn("AgentConfig.resolve")(function* (agent: AgentConfig, permission: AgentPermission) {
  const { read, edit, ...shared } = typeof agent === "string" ? presets[agent] : agent
  const args = permission === "read" ? read : edit
  if (args === undefined) return yield* AgentEditUnsupported.make({ command: shared.command })
  return { ...shared, args: [...shared.args, ...args] } satisfies AgentCommand
})
