# Preludes

A trait's `prelude` lists steps for an agent to carry out before the trait is
checked, such as reading other files or the change's history. What the agent
finds is added to the evidence the check weighs.

## Configure the agent

Name the agent under `prelude` in `traits/config.json`:

- `kind`: `command` (the default) or `codex`.
- `command`: the program to run, from the workspace root.
- `args`: its arguments. The task's instructions go to the program on standard
  input, not as an argument.
- `timeoutSeconds`: the most time one task may take (default 600). When a task
  takes longer, Traits stops the program and every process it started. The trait
  is then not assessed.

With `kind: "command"`, the program prints what it found. A program that prints
a result as `claude -p --output-format json` does also reports what the task
cost, which counts against `--stop-after-cost`. When the result reports an error
(`is_error`, or a `subtype` other than `success`), the trait is not assessed.

With `kind: "codex"`, Traits runs `codex exec` and adds `--json`,
`--output-last-message <file>` and `-` to the arguments. What the task found is
the last message. The tokens it used come from the `turn.completed` event. The
trait is not assessed when Codex exits with an error, does not finish its turn,
or writes no last message.

## Keep the agent read-only

The agent can do what its arguments let it do. Give it only what reading needs,
and turn off MCP servers, hooks and slash commands, because they can act on the
prompt.

For Claude Code:

```json
{
  "prelude": {
    "command": "claude",
    "args": [
      "-p",
      "--output-format",
      "json",
      "--permission-mode",
      "dontAsk",
      "--tools",
      "Read,Grep,Glob,Bash",
      "--allowedTools",
      "Read",
      "Grep",
      "Glob",
      "Bash(git diff:*)",
      "Bash(git log:*)",
      "Bash(git show:*)",
      "--disallowedTools",
      "Bash(git * --output*)",
      "Bash(git * -o *)",
      "--disable-slash-commands",
      "--strict-mcp-config",
      "--settings",
      "{\"disableAllHooks\":true}"
    ],
    "timeoutSeconds": 300
  }
}
```

- `--tools` sets which tools exist, `--allowedTools` sets which of them run
  without a prompt, and `--permission-mode dontAsk` refuses all others.
- `git diff` and `git log` can write files with `--output`, so the
  `--disallowedTools` patterns refuse that.
- `--strict-mcp-config` without `--mcp-config` starts no MCP servers. Claude
  Code rejects it when an administrator has installed `managed-mcp.json`; leave
  it out in that case.

For Codex:

```json
{
  "prelude": {
    "kind": "codex",
    "command": "codex",
    "args": [
      "exec",
      "--ephemeral",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--config",
      "features.plugins=false",
      "--config",
      "features.apps=false",
      "--config",
      "web_search=\"disabled\"",
      "--config",
      "mcp_servers.<name>.enabled=false"
    ],
    "timeoutSeconds": 300
  }
}
```

- `--sandbox read-only` lets the commands Codex runs read, but not write.
- `--ephemeral` keeps the session out of Codex's history.
- Plugins and apps add MCP servers, so turn them off.
- `mcp_servers={}` does not remove servers. Turn off each server from
  `config.toml` that `codex mcp list` shows, by its name.
