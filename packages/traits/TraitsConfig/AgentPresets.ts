import { Schema as S } from "effect"

import type { CustomAgent } from "./CustomAgent.ts"

/** The name of a built-in agent preset. */
export type AgentPresetName = typeof AgentPresetName.Type
export const AgentPresetName = S.Literals(["opencode", "claude", "codex", "grok", "copilot"])

export const agentPresets = {
  opencode: {
    command: "opencode",
    args: ["run"],
    read: ["--agent", "plan"],
    edit: ["--agent", "build"]
  },
  claude: {
    command: "claude",
    args: ["--print", "--strict-mcp-config", "--disallowedTools", "mcp__*"],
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
} as const satisfies Record<AgentPresetName, CustomAgent>
