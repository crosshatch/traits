import { Record, Schema as S } from "effect"

export const agentPresets = {
  opencode: {
    displayName: "OpenCode",
    command: "opencode",
    args: ["run"],
    read: ["--agent", "plan"],
    edit: ["--agent", "build"]
  },
  claude: {
    displayName: "Claude Code",
    command: "claude",
    args: ["--print", "--strict-mcp-config", "--disallowedTools", "mcp__*"],
    read: ["--tools", "Read,Glob,Grep"],
    edit: ["--tools", "Read,Glob,Grep,Edit,Write", "--permission-mode", "acceptEdits"]
  },
  codex: {
    displayName: "Codex",
    command: "codex",
    args: ["exec"],
    read: ["--sandbox", "read-only", "-"],
    edit: ["--sandbox", "workspace-write", "-"]
  },
  grok: {
    displayName: "Grok",
    command: "grok",
    args: ["--single", "--deny", "mcp__*"],
    read: ["--tools", "Read,Glob,Grep"],
    edit: ["--tools", "Read,Glob,Grep,Edit,Write", "--permission-mode", "acceptEdits"]
  },
  copilot: {
    displayName: "GitHub Copilot",
    command: "copilot",
    args: ["--no-ask-user", "--disable-builtin-mcps"],
    read: ["--silent", "--deny-tool=write"],
    edit: ["--allow-tool=write"]
  }
} as const

export type AgentPreset = typeof AgentPreset.Type
export const AgentPreset = S.Literals(Record.keys(agentPresets))
