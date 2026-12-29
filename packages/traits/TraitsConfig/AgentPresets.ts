import { Schema as S } from "effect"

/** The name of a built-in agent preset. */
export type AgentPresetName = typeof AgentPresetName.Type
export const AgentPresetName = S.Literals(["opencode", "claude", "codex"])

/** Each preset runs its harness without the means to edit files. Extra arguments go between the leading and trailing ones. */
export const agentPresets = {
  opencode: {
    command: "opencode",
    leading: ["run"],
    trailing: ["--agent", "plan"]
  },
  claude: {
    command: "claude",
    leading: ["--print", "--strict-mcp-config", "--disallowedTools", "mcp__*"],
    trailing: ["--tools", "Read,Glob,Grep"]
  },
  codex: {
    command: "codex",
    leading: ["exec"],
    trailing: ["--sandbox", "read-only", "-"]
  }
} as const satisfies Record<
  AgentPresetName,
  { readonly command: string; readonly leading: ReadonlyArray<string>; readonly trailing: ReadonlyArray<string> }
>
